import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class AudioService {
  private audioCtx: AudioContext | null = null;
  private oscillator: OscillatorNode | null = null;
  private gainNode: GainNode | null = null;

  readonly isPlaying = signal(false);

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

  async playNote(frequency: number): Promise<void> {
    this.stopNote();

    const ctx = this.ensureContext();

    // Resume context if suspended (browser autoplay policy)
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const wave = this.createHarmonicaWave(ctx);

    this.oscillator = ctx.createOscillator();
    this.oscillator.setPeriodicWave(wave);
    this.oscillator.frequency.setValueAtTime(frequency, ctx.currentTime);

    this.gainNode = ctx.createGain();
    this.gainNode.gain.setValueAtTime(0, ctx.currentTime);
    // Smooth fade-in over 50ms to avoid click
    this.gainNode.gain.linearRampToValueAtTime(0.3, ctx.currentTime + 0.05);

    this.oscillator.connect(this.gainNode);
    this.gainNode.connect(ctx.destination);
    this.oscillator.start();

    this.isPlaying.set(true);
  }

  stopNote(): void {
    if (this.gainNode && this.audioCtx) {
      // Smooth fade-out over 50ms to avoid click
      this.gainNode.gain.cancelScheduledValues(this.audioCtx.currentTime);
      this.gainNode.gain.setValueAtTime(this.gainNode.gain.value, this.audioCtx.currentTime);
      this.gainNode.gain.linearRampToValueAtTime(0, this.audioCtx.currentTime + 0.05);
    }

    if (this.oscillator) {
      const osc = this.oscillator;
      // Stop after fade-out completes
      setTimeout(() => {
        try { osc.stop(); } catch { /* already stopped */ }
        try { osc.disconnect(); } catch { /* already disconnected */ }
      }, 60);
      this.oscillator = null;
    }

    if (this.gainNode) {
      const gain = this.gainNode;
      setTimeout(() => {
        try { gain.disconnect(); } catch { /* already disconnected */ }
      }, 60);
      this.gainNode = null;
    }

    this.isPlaying.set(false);
  }
}
