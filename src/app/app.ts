import { Component, computed, effect, inject, OnDestroy, signal } from '@angular/core';
import { KeySelector } from './components/key-selector/key-selector';
import { NoteSelector } from './components/note-selector/note-selector';
import { Tuner } from './components/tuner/tuner';
import { AudioService } from './services/audio.service';
import { PitchDetectionService } from './services/pitch-detection.service';
import { type HarmonicaKey, type HarmonicaNote } from './models/harmonica.model';

type CycleMode = 'forward' | 'pingPongRepeatEnds' | 'pingPongNoRepeatEnds';

@Component({
  selector: 'app-root',
  imports: [KeySelector, NoteSelector, Tuner],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly audio = inject(AudioService);
  private readonly pitchDetection = inject(PitchDetectionService);
  private cycleIntervalId: number | null = null;

  readonly selectedKey = signal<HarmonicaKey>('C');
  readonly selectedNotes = signal<HarmonicaNote[]>([]);
  readonly noteDurationMs = signal(1000);
  readonly cycleMode = signal<CycleMode>('forward');
  readonly isCycling = signal(false);
  readonly currentPlaybackStep = signal(0);

  readonly isPlaying = this.audio.isPlaying;
  readonly isListening = this.pitchDetection.isListening;
  readonly detectedPitch = this.pitchDetection.detectedPitch;
  readonly clarity = this.pitchDetection.clarity;

  readonly canStart = computed(() => this.selectedNotes().length > 0);

  readonly cycleSequence = computed(() => {
    const notes = this.selectedNotes();
    const length = notes.length;

    if (length === 0) return [] as number[];
    if (length === 1) return [0];

    const ascending = Array.from({ length }, (_, index) => index);

    switch (this.cycleMode()) {
      case 'forward':
        return ascending;
      case 'pingPongRepeatEnds': {
        const descending = Array.from({ length }, (_, index) => length - 1 - index);
        return [...ascending, ...descending];
      }
      case 'pingPongNoRepeatEnds': {
        const descendingWithoutEnds = Array.from(
          { length: Math.max(0, length - 2) },
          (_, index) => length - 2 - index,
        );
        return [...ascending, ...descendingWithoutEnds];
      }
    }
  });

  readonly currentCycleNote = computed(() => {
    const notes = this.selectedNotes();
    if (notes.length === 0) return null;
    const sequence = this.cycleSequence();
    if (sequence.length === 0) return null;
    const step = this.currentPlaybackStep() % sequence.length;
    const index = sequence[step] ?? 0;
    return notes[index];
  });

  readonly currentCycleNoteLabel = computed(() => {
    const note = this.currentCycleNote();
    if (!note) return '';
    return `${note.noteName}${note.octave}`;
  });

  constructor() {
    // Reset selected notes when key changes.
    effect(() => {
      this.selectedKey();
      this.selectedNotes.set([]);
      this.stop();
    });

    // Keep cycle index in range if selected notes change.
    effect(() => {
      const sequence = this.cycleSequence();
      if (sequence.length === 0) {
        this.currentPlaybackStep.set(0);
        return;
      }
      if (this.currentPlaybackStep() >= sequence.length) {
        this.currentPlaybackStep.set(0);
      }
    });
  }

  ngOnDestroy(): void {
    this.stop();
  }

  async start(): Promise<void> {
    if (!this.canStart() || this.isCycling()) return;

    this.stop();

    try {
      await this.pitchDetection.startListening();
      this.isCycling.set(true);
      this.currentPlaybackStep.set(0);
      await this.playCurrentCycleNote();
      this.setupCycleInterval();
    } catch (error) {
      console.error('Unable to start cycle playback:', error);
      this.stop();
    }
  }

  stop(): void {
    this.clearCycleInterval();
    this.isCycling.set(false);
    this.audio.stopNote();
    this.pitchDetection.stopListening();
  }

  setNoteDuration(value: number): void {
    const duration = Number.isFinite(value) ? Math.round(value) : 1000;
    const clamped = Math.max(200, Math.min(4000, duration));
    this.noteDurationMs.set(clamped);

    if (this.isCycling()) {
      this.setupCycleInterval();
    }
  }

  setCycleMode(mode: CycleMode): void {
    this.cycleMode.set(mode);
    this.currentPlaybackStep.set(0);

    if (this.isCycling()) {
      void this.playCurrentCycleNote();
      this.setupCycleInterval();
    }
  }

  private async playCurrentCycleNote(): Promise<void> {
    const note = this.currentCycleNote();
    if (!note) return;
    await this.audio.playNote(note.frequency);
  }

  private setupCycleInterval(): void {
    this.clearCycleInterval();

    this.cycleIntervalId = window.setInterval(() => {
      const sequence = this.cycleSequence();
      if (sequence.length === 0) {
        this.stop();
        return;
      }

      const nextStep = (this.currentPlaybackStep() + 1) % sequence.length;
      this.currentPlaybackStep.set(nextStep);
      void this.playCurrentCycleNote();
    }, this.noteDurationMs());
  }

  private clearCycleInterval(): void {
    if (this.cycleIntervalId === null) return;
    clearInterval(this.cycleIntervalId);
    this.cycleIntervalId = null;
  }
}
