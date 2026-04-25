export const NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
export type NoteName = (typeof NOTE_NAMES)[number];
export type HarmonicaKey = NoteName;
export type Hole = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type NoteType =
  | 'blow'
  | 'draw'
  | 'bend-1'
  | 'bend-2'
  | 'bend-3'
  | 'overblow'
  | 'overdraw';

export interface HarmonicaNote {
  hole: Hole;
  noteType: NoteType;
  noteName: NoteName;
  octave: number;
  frequency: number;
  midiNote: number;
}

/** Convert a MIDI note number to frequency in Hz. */
export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Convert a note name + octave to MIDI note number. */
function noteToMidi(name: NoteName, octave: number): number {
  const semitone = NOTE_NAMES.indexOf(name);
  return (octave + 1) * 12 + semitone;
}

/** Transpose a MIDI note number by a number of semitones and return { noteName, octave, midiNote, frequency }. */
function transposeMidi(midi: number, semitones: number) {
  const newMidi = midi + semitones;
  const noteIndex = ((newMidi % 12) + 12) % 12;
  const octave = Math.floor(newMidi / 12) - 1;
  return {
    noteName: NOTE_NAMES[noteIndex],
    octave,
    midiNote: newMidi,
    frequency: midiToFrequency(newMidi),
  };
}

/**
 * Base layout entry for key of C.
 * Each entry: [hole, noteType, noteName, octave]
 */
type BaseEntry = [Hole, NoteType, NoteName, number];

const BASE_LAYOUT_C: BaseEntry[] = [
  // Hole 1
  [1, 'blow', 'C', 4],
  [1, 'draw', 'D', 4],
  [1, 'bend-1', 'Db', 4],
  [1, 'overblow', 'Eb', 4],

  // Hole 2
  [2, 'blow', 'E', 4],
  [2, 'draw', 'G', 4],
  [2, 'bend-1', 'F#', 4],
  [2, 'bend-2', 'F', 4],
  [2, 'overblow', 'Ab', 4],

  // Hole 3
  [3, 'blow', 'G', 4],
  [3, 'draw', 'B', 4],
  [3, 'bend-1', 'Bb', 4],
  [3, 'bend-2', 'A', 4],
  [3, 'bend-3', 'Ab', 4],
  [3, 'overblow', 'Db', 5],

  // Hole 4
  [4, 'blow', 'C', 5],
  [4, 'draw', 'D', 5],
  [4, 'bend-1', 'Db', 5],
  [4, 'overblow', 'Eb', 5],

  // Hole 5
  [5, 'blow', 'E', 5],
  [5, 'draw', 'F', 5],
  [5, 'overblow', 'F#', 5],

  // Hole 6
  [6, 'blow', 'G', 5],
  [6, 'draw', 'A', 5],
  [6, 'bend-1', 'Ab', 5],
  [6, 'overblow', 'Bb', 5],

  // Hole 7
  [7, 'blow', 'C', 6],
  [7, 'draw', 'B', 5],
  [7, 'overdraw', 'Db', 6],

  // Hole 8
  [8, 'blow', 'E', 6],
  [8, 'draw', 'D', 6],
  [8, 'bend-1', 'Eb', 6],
  [8, 'overdraw', 'F', 6],

  // Hole 9
  [9, 'blow', 'G', 6],
  [9, 'draw', 'F', 6],
  [9, 'bend-1', 'F#', 6],
  [9, 'overdraw', 'Ab', 6],

  // Hole 10
  [10, 'blow', 'C', 7],
  [10, 'draw', 'A', 6],
  [10, 'bend-1', 'Bb', 6],
  [10, 'bend-2', 'Ab', 6],
  [10, 'overdraw', 'B', 6],
];

/** Get the semitone offset from C for a given harmonica key. */
function keyOffset(key: HarmonicaKey): number {
  return NOTE_NAMES.indexOf(key);
}

/** Get the full note layout for a harmonica in the given key. */
export function getLayoutForKey(key: HarmonicaKey): HarmonicaNote[] {
  const offset = keyOffset(key);
  return BASE_LAYOUT_C.map(([hole, noteType, noteName, octave]) => {
    const baseMidi = noteToMidi(noteName, octave);
    const transposed = transposeMidi(baseMidi, offset);
    return {
      hole,
      noteType,
      noteName: transposed.noteName,
      octave: transposed.octave,
      midiNote: transposed.midiNote,
      frequency: transposed.frequency,
    };
  });
}

/** Get notes for a specific hole in a given key. */
export function getNotesForHole(key: HarmonicaKey, hole: Hole): HarmonicaNote[] {
  return getLayoutForKey(key).filter(n => n.hole === hole);
}

/** User-friendly label for a note type. */
export function noteTypeLabel(type: NoteType): string {
  switch (type) {
    case 'blow': return 'Blow';
    case 'draw': return 'Draw';
    case 'bend-1': return "Bend ½";
    case 'bend-2': return 'Bend 1';
    case 'bend-3': return 'Bend 1½';
    case 'overblow': return 'Overblow';
    case 'overdraw': return 'Overdraw';
  }
}

/** Returns true if the note type is a bend (not blow/draw/overblow/overdraw). */
export function isBend(type: NoteType): boolean {
  return type === 'bend-1' || type === 'bend-2' || type === 'bend-3';
}

/** Returns true if the note type is an advanced technique (overblow/overdraw). */
export function isAdvanced(type: NoteType): boolean {
  return type === 'overblow' || type === 'overdraw';
}
