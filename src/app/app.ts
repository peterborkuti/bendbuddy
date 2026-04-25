import { Component, computed, effect, inject, OnDestroy, signal } from '@angular/core';
import { KeySelector } from './components/key-selector/key-selector';
import { NoteSelector } from './components/note-selector/note-selector';
import { Tuner } from './components/tuner/tuner';
import { AudioService } from './services/audio.service';
import { PitchDetectionService } from './services/pitch-detection.service';
import { type HarmonicaKey, type HarmonicaNote } from './models/harmonica.model';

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
  readonly isCycling = signal(false);
  readonly currentPlaybackIndex = signal(0);

  readonly isPlaying = this.audio.isPlaying;
  readonly isListening = this.pitchDetection.isListening;
  readonly detectedPitch = this.pitchDetection.detectedPitch;
  readonly clarity = this.pitchDetection.clarity;

  readonly canStart = computed(() => this.selectedNotes().length > 0);

  readonly currentCycleNote = computed(() => {
    const notes = this.selectedNotes();
    if (notes.length === 0) return null;
    const index = this.currentPlaybackIndex() % notes.length;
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
      const notes = this.selectedNotes();
      if (notes.length === 0) {
        this.currentPlaybackIndex.set(0);
        return;
      }
      if (this.currentPlaybackIndex() >= notes.length) {
        this.currentPlaybackIndex.set(0);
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
      this.currentPlaybackIndex.set(0);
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

  private async playCurrentCycleNote(): Promise<void> {
    const note = this.currentCycleNote();
    if (!note) return;
    await this.audio.playNote(note.frequency);
  }

  private setupCycleInterval(): void {
    this.clearCycleInterval();

    this.cycleIntervalId = window.setInterval(() => {
      const notes = this.selectedNotes();
      if (notes.length === 0) {
        this.stop();
        return;
      }

      const nextIndex = (this.currentPlaybackIndex() + 1) % notes.length;
      this.currentPlaybackIndex.set(nextIndex);
      void this.playCurrentCycleNote();
    }, this.noteDurationMs());
  }

  private clearCycleInterval(): void {
    if (this.cycleIntervalId === null) return;
    clearInterval(this.cycleIntervalId);
    this.cycleIntervalId = null;
  }
}
