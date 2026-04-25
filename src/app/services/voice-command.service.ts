import { Injectable, signal } from '@angular/core';

export type VoiceCommand = 'start' | 'stop';

/**
 * Listens for the spoken words "start" and "stop" using the browser's
 * SpeechRecognition API and forwards them to a registered handler.
 *
 * Recognition restarts automatically when it ends (required by Chrome, which
 * stops recognition after a period of silence).
 */
@Injectable({ providedIn: 'root' })
export class VoiceCommandService {
  readonly isActive = signal(false);

  readonly isSupported: boolean =
    'SpeechRecognition' in window || 'webkitSpeechRecognition' in window;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private recognition: any = null;
  private handler: ((cmd: VoiceCommand) => void) | null = null;

  enable(handler: (cmd: VoiceCommand) => void): void {
    if (!this.isSupported || this.isActive()) return;
    this.handler = handler;
    this.isActive.set(true);
    this.startRecognition();
  }

  disable(): void {
    this.handler = null;
    this.isActive.set(false);
    if (this.recognition) {
      this.recognition.onend = null;
      this.recognition.abort();
      this.recognition = null;
    }
  }

  toggle(handler: (cmd: VoiceCommand) => void): void {
    if (this.isActive()) {
      this.disable();
    } else {
      this.enable(handler);
    }
  }

  private startRecognition(): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const Ctor = (window as any)['SpeechRecognition'] ?? (window as any)['webkitSpeechRecognition'];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r: any = new Ctor();
    r.continuous = true;
    r.interimResults = false;
    r.lang = 'en-US';
    r.maxAlternatives = 3;

    r.onresult = (event: Event) => {
      const e = event as unknown as { results: SpeechRecognitionResultList };
      const result = e.results[e.results.length - 1];
      for (let i = 0; i < result.length; i++) {
        const word = result[i].transcript.trim().toLowerCase();
        if (word.includes('start')) {
          this.handler?.('start');
          return;
        }
        if (word.includes('stop')) {
          this.handler?.('stop');
          return;
        }
      }
    };

    // Chrome stops recognition automatically; restart to keep it going.
    r.onend = () => {
      if (this.isActive()) {
        this.startRecognition();
      }
    };

    r.onerror = (event: Event) => {
      const e = event as unknown as { error: string };
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.disable();
      }
    };

    r.start();
    this.recognition = r;
  }
}
