import { Component, computed, effect, inject, OnDestroy, signal } from '@angular/core';
import { KeySelector } from './components/key-selector/key-selector';
import { NoteSelector } from './components/note-selector/note-selector';
import { Tuner } from './components/tuner/tuner';
import { AudioService } from './services/audio.service';
import { PitchDetectionService } from './services/pitch-detection.service';
import { VoiceCoachingService } from './services/voice-coaching.service';
import { VoiceCommandService } from './services/voice-command.service';
import { type HarmonicaKey, type HarmonicaNote, type NoteType } from './models/harmonica.model';

type CycleMode = 'forward' | 'pingPongRepeatEnds' | 'pingPongNoRepeatEnds' | 'shuffle';

@Component({
  selector: 'app-root',
  imports: [KeySelector, NoteSelector, Tuner],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly audio = inject(AudioService);
  private readonly pitchDetection = inject(PitchDetectionService);
  readonly coaching = inject(VoiceCoachingService);
  readonly voiceCommands = inject(VoiceCommandService);
  private cycleIntervalId: number | null = null;

  /** Last pitch-feedback status spoken, reset on each new note. */
  private lastSpokenPitchStatus: string | null = null;

  readonly selectedKey = signal<HarmonicaKey>('C');
  readonly selectedNotes = signal<HarmonicaNote[]>([]);
  readonly noteDurationMs = signal(1000);
  readonly cycleMode = signal<CycleMode>('forward');
  readonly isCycling = signal(false);
  readonly currentPlaybackStep = signal(0);
  private readonly shuffleOrder = signal<number[]>([]);

  readonly isPlaying = this.audio.isPlaying;
  readonly volume = this.audio.volume;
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
      case 'shuffle':
        return this.shuffleOrder().length === length ? this.shuffleOrder() : ascending;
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

    // Announce the current note whenever it changes while cycling.
    effect(() => {
      const note = this.currentCycleNote();
      if (!this.isCycling() || !note) return;
      this.lastSpokenPitchStatus = null;
      this.coaching.speak(this.noteVoiceLabel(note), true);
    });

    // Give pitch feedback while cycling.
    effect(() => {
      const pitch = this.detectedPitch();
      const note = this.currentCycleNote();
      if (!this.isCycling() || !note || pitch === null) {
        this.lastSpokenPitchStatus = null;
        return;
      }

      const cents = 1200 * Math.log2(pitch / note.frequency);
      const abs = Math.abs(cents);
      const status = abs <= 10 ? 'in-tune' : cents < 0 ? 'flat' : 'sharp';

      if (status === this.lastSpokenPitchStatus) return;
      this.lastSpokenPitchStatus = status;

      if (status === 'flat') this.coaching.speak('too low');
      else if (status === 'sharp') this.coaching.speak('too high');
      else this.coaching.speak('good');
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

    // Rebuild random order when note selection changes in shuffle mode.
    effect(() => {
      const length = this.selectedNotes().length;
      if (this.cycleMode() !== 'shuffle') return;
      if (length <= 1) {
        this.shuffleOrder.set(length === 1 ? [0] : []);
        this.currentPlaybackStep.set(0);
        return;
      }
      this.refreshShuffleOrder();
      this.currentPlaybackStep.set(0);
    });
  }

  ngOnDestroy(): void {
    this.stop();
    this.voiceCommands.disable();
  }

  toggleVoiceCommands(): void {
    this.voiceCommands.toggle((cmd) => {
      if (cmd === 'start') void this.start();
      else this.stop();
    });
  }

  async start(): Promise<void> {
    if (!this.canStart() || this.isCycling()) return;

    this.stop();

    try {
      await this.pitchDetection.startListening();
      if (this.cycleMode() === 'shuffle') {
        this.refreshShuffleOrder();
      }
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
    this.coaching.cancel();
  }

  setVolume(value: number): void {
    this.audio.setVolume(value / 100);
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
    if (mode === 'shuffle') {
      this.refreshShuffleOrder();
    }
    this.currentPlaybackStep.set(0);

    if (this.isCycling()) {
      void this.playCurrentCycleNote();
      this.setupCycleInterval();
    }
  }

  private noteVoiceLabel(note: HarmonicaNote): string {
    const typeLabel = this.noteTypeVoiceLabel(note.noteType);
    return `Hole ${note.hole}, ${typeLabel}`;
  }

  private noteTypeVoiceLabel(type: NoteType): string {
    switch (type) {
      case 'blow':     return 'blow';
      case 'draw':     return 'draw';
      case 'bend-1':   return 'bend one';
      case 'bend-2':   return 'bend two';
      case 'bend-3':   return 'bend three';
      case 'overblow': return 'overblow';
      case 'overdraw': return 'overdraw';
    }
  }

  private async playCurrentCycleNote(): Promise<void> {
    const note = this.currentCycleNote();
    if (!note) return;
    await this.audio.playNote(note.frequency);
  }

  private readonly PAUSE_MS = 150;

  private refreshShuffleOrder(): void {
    const length = this.selectedNotes().length;
    const indices = Array.from({ length }, (_, index) => index);

    // Fisher-Yates shuffle for an unbiased random order.
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = indices[i];
      indices[i] = indices[j];
      indices[j] = tmp;
    }

    this.shuffleOrder.set(indices);
  }

  private setupCycleInterval(): void {
    this.clearCycleInterval();

    this.cycleIntervalId = window.setInterval(() => {
      const sequence = this.cycleSequence();
      if (sequence.length === 0) {
        this.stop();
        return;
      }

      // Silence current note, pause briefly, then start the next one.
      this.audio.silenceNote();
      window.setTimeout(() => {
        if (!this.isCycling()) return;
        let nextStep = this.currentPlaybackStep() + 1;

        if (nextStep >= sequence.length) {
          if (this.cycleMode() === 'shuffle') {
            this.refreshShuffleOrder();
          }
          nextStep = 0;
        }

        this.currentPlaybackStep.set(nextStep);
        void this.playCurrentCycleNote();
      }, this.PAUSE_MS);
    }, this.noteDurationMs());
  }

  private clearCycleInterval(): void {
    if (this.cycleIntervalId === null) return;
    clearInterval(this.cycleIntervalId);
    this.cycleIntervalId = null;
  }
}
