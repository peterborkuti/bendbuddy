import { Component, computed, input, model } from '@angular/core';
import {
  type HarmonicaKey,
  type HarmonicaNote,
  type Hole,
  getLayoutForKey,
  noteTypeLabel,
  isBend,
  isAdvanced,
} from '../../models/harmonica.model';

@Component({
  selector: 'app-note-selector',
  templateUrl: './note-selector.html',
  styleUrl: './note-selector.scss',
})
export class NoteSelector {
  readonly harmonicaKey = input.required<HarmonicaKey>();
  readonly selectedNotes = model<HarmonicaNote[]>([]);
  readonly activeNote = input<HarmonicaNote | null>(null);

  readonly holes: Hole[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  readonly layout = computed(() => getLayoutForKey(this.harmonicaKey()));

  notesForHole(hole: Hole): HarmonicaNote[] {
    return this.layout().filter(n => n.hole === hole);
  }

  label(note: HarmonicaNote): string {
    return noteTypeLabel(note.noteType);
  }

  isBend(note: HarmonicaNote): boolean {
    return isBend(note.noteType);
  }

  isAdvanced(note: HarmonicaNote): boolean {
    return isAdvanced(note.noteType);
  }

  isSelected(note: HarmonicaNote): boolean {
    return this.selectedNotes().some(
      selected => selected.hole === note.hole && selected.noteType === note.noteType,
    );
  }

  isPlaying(note: HarmonicaNote): boolean {
    const active = this.activeNote();
    if (!active) return false;
    return active.hole === note.hole && active.noteType === note.noteType;
  }

  select(note: HarmonicaNote): void {
    const current = this.selectedNotes();
    const idx = current.findIndex(
      selected => selected.hole === note.hole && selected.noteType === note.noteType,
    );

    if (idx >= 0) {
      const next = current.slice();
      next.splice(idx, 1);
      this.selectedNotes.set(next);
      return;
    }

    this.selectedNotes.set([...current, note]);
  }

  noteClass(note: HarmonicaNote): string {
    if (note.noteType === 'blow') return 'blow';
    if (note.noteType === 'draw') return 'draw';
    if (isBend(note.noteType)) return 'bend';
    return 'advanced';
  }
}
