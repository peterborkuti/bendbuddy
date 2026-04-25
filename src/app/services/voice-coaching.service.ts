import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class VoiceCoachingService {
  readonly isEnabled = signal(true);

  private lastSpokenAt = 0;

  /** Minimum gap between non-interrupt messages, in ms. */
  private readonly MIN_GAP_MS = 1500;

  /**
   * Speak a message via the browser's speech synthesis.
   *
   * @param text      The message to speak.
   * @param interrupt When true, any ongoing speech is cancelled first and the
   *                  minimum-gap throttle is bypassed (use for note announcements).
   */
  speak(text: string, interrupt = false): void {
    if (!this.isEnabled()) return;
    if (!('speechSynthesis' in window)) return;

    const now = Date.now();

    if (interrupt) {
      window.speechSynthesis.cancel();
    } else if (now - this.lastSpokenAt < this.MIN_GAP_MS) {
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.1;
    utterance.volume = 1.0;
    window.speechSynthesis.speak(utterance);

    this.lastSpokenAt = now;
  }

  cancel(): void {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  toggle(): void {
    this.isEnabled.update(v => !v);
    if (!this.isEnabled()) {
      this.cancel();
    }
  }
}
