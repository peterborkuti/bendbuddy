import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class AudioService {
  private audioCtx: AudioContext | null = null;
  private oscillator: OscillatorNode | null = null;
  private envelopeGain: GainNode | null = null;
  private preGain: GainNode | null = null;
  private highpassFilter: BiquadFilterNode | null = null;
  private lowpassFilter: BiquadFilterNode | null = null;
  private presenceFilter: BiquadFilterNode | null = null;
  private saturationNode: WaveShaperNode | null = null;
  private compressorNode: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;

  readonly isPlaying = signal(false);
  readonly volume = signal(0.1);

  setVolume(value: number): void {
    const clamped = Math.max(0, Math.min(1, value));
    this.volume.set(clamped);
    if (this.masterGain && this.audioCtx) {
      this.masterGain.gain.setTargetAtTime(
        clamped * 0.25,
        this.audioCtx.currentTime,
        0.02,
      );
    }
  }

  private ensureContext(): AudioContext {
    if (!this.audioCtx) {
      this.audioCtx = new AudioContext();
    }
    return this.audioCtx;
  }

  /** Build a PeriodicWave that approximates a harmonica reed timbre. */
  private createHarmonicaWave(ctx: AudioContext): PeriodicWave {
    // Harmonica has strong fundamental, prominent odd harmonics, weaker even harmonics
    // Coefficients: [DC offset, fundamental, 2nd, 3rd, 4th, 5th, 6th, 7th, 8th]
    const real = new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const imag = new Float32Array([
      0,     // DC
      1.0,   // fundamental
      0.4,   // 2nd harmonic (even, weaker)
      0.7,   // 3rd harmonic (odd, strong)
      0.2,   // 4th harmonic
      0.5,   // 5th harmonic (odd, moderate)
      0.1,   // 6th harmonic
      0.3,   // 7th harmonic (odd)
      0.05,  // 8th harmonic (rolloff)
    ]);
    return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
  }

  /** Soft saturation curve for a warmer, less sterile tone. */
  private createSaturationCurve(amount = 40): Float32Array<ArrayBuffer> {
    const k = amount;
    const samples = 1024;
    const curve: Float32Array<ArrayBuffer> = new Float32Array(
      new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT),
    );
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
    }
    return curve;
  }

  /** Build and start the synth graph once; subsequent notes reuse it. */
  private ensureSynthGraph(frequency: number): void {
    const ctx = this.ensureContext();
    if (this.oscillator) return;

    const wave = this.createHarmonicaWave(ctx);

    this.oscillator = ctx.createOscillator();
    this.oscillator.setPeriodicWave(wave);
    this.oscillator.frequency.setValueAtTime(frequency, ctx.currentTime);

    this.envelopeGain = ctx.createGain();
    this.envelopeGain.gain.setValueAtTime(0.0001, ctx.currentTime);

    this.preGain = ctx.createGain();
    this.preGain.gain.setValueAtTime(1.0, ctx.currentTime);

    this.highpassFilter = ctx.createBiquadFilter();
    this.highpassFilter.type = 'highpass';
    this.highpassFilter.frequency.setValueAtTime(140, ctx.currentTime);
    this.highpassFilter.Q.setValueAtTime(0.7, ctx.currentTime);

    this.lowpassFilter = ctx.createBiquadFilter();
    this.lowpassFilter.type = 'lowpass';
    this.lowpassFilter.frequency.setValueAtTime(3600, ctx.currentTime);
    this.lowpassFilter.Q.setValueAtTime(0.8, ctx.currentTime);

    this.presenceFilter = ctx.createBiquadFilter();
    this.presenceFilter.type = 'peaking';
    this.presenceFilter.frequency.setValueAtTime(1800, ctx.currentTime);
    this.presenceFilter.Q.setValueAtTime(1.1, ctx.currentTime);
    this.presenceFilter.gain.setValueAtTime(1.8, ctx.currentTime);

    this.saturationNode = ctx.createWaveShaper();
    this.saturationNode.curve = this.createSaturationCurve(24);
    this.saturationNode.oversample = '4x';

    this.compressorNode = ctx.createDynamicsCompressor();
    this.compressorNode.threshold.setValueAtTime(-18, ctx.currentTime);
    this.compressorNode.knee.setValueAtTime(16, ctx.currentTime);
    this.compressorNode.ratio.setValueAtTime(2.0, ctx.currentTime);
    this.compressorNode.attack.setValueAtTime(0.004, ctx.currentTime);
    this.compressorNode.release.setValueAtTime(0.14, ctx.currentTime);

    this.masterGain = ctx.createGain();
    // Scale by current volume (0–1) mapped to 0–0.25 headroom range.
    this.masterGain.gain.setValueAtTime(this.volume() * 0.25, ctx.currentTime);

    this.oscillator.connect(this.envelopeGain);
    this.envelopeGain.connect(this.preGain);
    this.preGain.connect(this.highpassFilter);
    this.highpassFilter.connect(this.lowpassFilter);
    this.lowpassFilter.connect(this.presenceFilter);
    this.presenceFilter.connect(this.saturationNode);
    this.saturationNode.connect(this.compressorNode);
    this.compressorNode.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    this.oscillator.start();
  }

  private destroySynthGraph(): void {
    const nodes = [
      this.oscillator,
      this.envelopeGain,
      this.preGain,
      this.highpassFilter,
      this.lowpassFilter,
      this.presenceFilter,
      this.saturationNode,
      this.compressorNode,
      this.masterGain,
    ];

    for (const node of nodes) {
      if (!node) continue;
      try {
        node.disconnect();
      } catch {
        // Ignore disconnect races during rapid start/stop.
      }
    }

    this.oscillator = null;
    this.envelopeGain = null;
    this.preGain = null;
    this.highpassFilter = null;
    this.lowpassFilter = null;
    this.presenceFilter = null;
    this.saturationNode = null;
    this.compressorNode = null;
    this.masterGain = null;
  }

  async playNote(frequency: number): Promise<void> {
    const ctx = this.ensureContext();

    // Resume context if suspended (browser autoplay policy)
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    this.ensureSynthGraph(frequency);

    if (!this.oscillator || !this.envelopeGain) return;

    const now = ctx.currentTime;

    // Frequency glide smooths note transitions between cycle steps.
    this.oscillator.frequency.cancelScheduledValues(now);
    this.oscillator.frequency.setTargetAtTime(frequency, now, 0.02);

    // ADSR-like contour: short dip (if already playing), attack, then sustain.
    const gain = this.envelopeGain.gain;
    const current = Math.max(0.0001, gain.value);
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(current, now);
    gain.linearRampToValueAtTime(this.isPlaying() ? 0.07 : 0.0001, now + 0.015);
    gain.linearRampToValueAtTime(0.34, now + 0.03);
    gain.linearRampToValueAtTime(0.23, now + 0.14);

    this.isPlaying.set(true);
  }

  /** Briefly silence the tone without destroying the synth graph, ready for the next note. */
  silenceNote(): void {
    if (!this.envelopeGain || !this.audioCtx) return;
    const now = this.audioCtx.currentTime;
    const gain = this.envelopeGain.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(Math.max(0.0001, gain.value), now);
    gain.linearRampToValueAtTime(0.0001, now + 0.06);
  }

  stopNote(): void {
    if (this.envelopeGain && this.audioCtx) {
      const now = this.audioCtx.currentTime;
      this.envelopeGain.gain.cancelScheduledValues(now);
      this.envelopeGain.gain.setValueAtTime(Math.max(0.0001, this.envelopeGain.gain.value), now);
      this.envelopeGain.gain.linearRampToValueAtTime(0.0001, now + 0.12);
    }

    if (this.oscillator) {
      const osc = this.oscillator;
      setTimeout(() => {
        try {
          osc.stop();
        } catch {
          // Oscillator can already be stopped during rapid user interactions.
        }
        this.destroySynthGraph();
      }, 140);
    } else {
      this.destroySynthGraph();
    }

    this.isPlaying.set(false);
  }
}
