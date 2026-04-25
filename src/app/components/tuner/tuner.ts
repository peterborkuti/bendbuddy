import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-tuner',
  templateUrl: './tuner.html',
  styleUrl: './tuner.scss',
})
export class Tuner {
  readonly targetFrequency = input.required<number>();
  readonly targetNoteName = input.required<string>();
  readonly detectedPitch = input<number | null>(null);
  readonly clarity = input(0);

  readonly cents = computed(() => {
    const detected = this.detectedPitch();
    const target = this.targetFrequency();
    if (detected === null || target <= 0) return null;
    return 1200 * Math.log2(detected / target);
  });

  readonly centsDisplay = computed(() => {
    const c = this.cents();
    if (c === null) return '—';
    const rounded = Math.round(c);
    return rounded > 0 ? `+${rounded}` : `${rounded}`;
  });

  readonly needleRotation = computed(() => {
    const c = this.cents();
    if (c === null) return 0;
    // Clamp to ±50 cents, map to ±45 degrees
    const clamped = Math.max(-50, Math.min(50, c));
    return (clamped / 50) * 45;
  });

  readonly status = computed<'flat' | 'sharp' | 'in-tune' | 'idle'>(() => {
    const c = this.cents();
    if (c === null) return 'idle';
    const abs = Math.abs(c);
    if (abs <= 5) return 'in-tune';
    return c < 0 ? 'flat' : 'sharp';
  });

  readonly statusLabel = computed(() => {
    switch (this.status()) {
      case 'flat': return 'Too Low';
      case 'sharp': return 'Too High';
      case 'in-tune': return 'In Tune!';
      case 'idle': return 'Play a note…';
    }
  });

  readonly statusZone = computed(() => {
    const c = this.cents();
    if (c === null) return 'idle';
    const abs = Math.abs(c);
    if (abs <= 5) return 'green';
    if (abs <= 15) return 'yellow';
    return 'red';
  });

  readonly detectedDisplay = computed(() => {
    const p = this.detectedPitch();
    if (p === null) return '—';
    return `${p.toFixed(1)} Hz`;
  });
}
