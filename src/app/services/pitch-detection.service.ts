import { Injectable, signal, OnDestroy } from '@angular/core';
import { PitchDetector } from 'pitchy';

@Injectable({ providedIn: 'root' })
export class PitchDetectionService implements OnDestroy {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private mediaStream: MediaStream | null = null;
  private rafId: number | null = null;
  private detector: PitchDetector<Float32Array<ArrayBuffer>> | null = null;
  private inputBuffer: Float32Array<ArrayBuffer> | null = null;

  readonly detectedPitch = signal<number | null>(null);
  readonly clarity = signal(0);
  readonly isListening = signal(false);

  private readonly CLARITY_THRESHOLD = 0.9;

  async startListening(): Promise<void> {
    if (this.isListening()) return;

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.mediaStream = stream;

    this.audioCtx = new AudioContext();
    const source = this.audioCtx.createMediaStreamSource(stream);

    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 2048;
    source.connect(this.analyser);

    const bufferLength = this.analyser.fftSize;
    this.inputBuffer = new Float32Array(bufferLength);
    this.detector = PitchDetector.forFloat32Array(bufferLength);

    this.isListening.set(true);
    this.detectLoop();
  }

  stopListening(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(t => t.stop());
      this.mediaStream = null;
    }

    if (this.audioCtx) {
      this.audioCtx.close();
      this.audioCtx = null;
    }

    this.analyser = null;
    this.detector = null;
    this.inputBuffer = null;

    this.detectedPitch.set(null);
    this.clarity.set(0);
    this.isListening.set(false);
  }

  ngOnDestroy(): void {
    this.stopListening();
  }

  private detectLoop(): void {
    if (!this.analyser || !this.detector || !this.inputBuffer || !this.audioCtx) return;

    this.analyser.getFloatTimeDomainData(this.inputBuffer);
    const [pitch, pitchClarity] = this.detector.findPitch(this.inputBuffer, this.audioCtx.sampleRate);

    this.clarity.set(pitchClarity);

    if (pitchClarity >= this.CLARITY_THRESHOLD && pitch > 50 && pitch < 2000) {
      this.detectedPitch.set(pitch);
    } else {
      this.detectedPitch.set(null);
    }

    this.rafId = requestAnimationFrame(() => this.detectLoop());
  }
}
