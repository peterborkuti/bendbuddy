import { Component, model } from '@angular/core';
import { NOTE_NAMES, type HarmonicaKey } from '../../models/harmonica.model';

@Component({
  selector: 'app-key-selector',
  templateUrl: './key-selector.html',
  styleUrl: './key-selector.scss',
})
export class KeySelector {
  readonly keys = NOTE_NAMES;
  readonly selectedKey = model.required<HarmonicaKey>();
}
