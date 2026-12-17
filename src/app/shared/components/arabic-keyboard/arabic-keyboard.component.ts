import {inject as languageInject} from '@angular/core';
import {LanguageService} from './../../../core/services/language.service';
import {TranslatePipe} from './../../../core/i18n/translation-pipes';
import { Component, EventEmitter, Output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

/** Le clavier n'a aucune connaissance d'Abjad ni de l'API. */
@Component({
  selector: 'app-arabic-keyboard',
  standalone: true,
  templateUrl: './arabic-keyboard.component.html',
  styleUrls: ['./arabic-keyboard.component.scss'],
  imports: [TranslatePipe, CommonModule]
})
export class ArabicKeyboardComponent {
  readonly i18n = languageInject(LanguageService);
  @Output() readonly characterSelected = new EventEmitter<string>();
  @Output() readonly backspacePressed = new EventEmitter<void>();
  @Output() readonly spacePressed = new EventEmitter<void>();
  @Output() readonly dismissed = new EventEmitter<void>();
  readonly variantsVisible = signal(false);

  readonly rows: readonly (readonly string[])[] = [
    ['ض', 'ص', 'ث', 'ق', 'ف', 'غ', 'ع', 'ه', 'خ', 'ح', 'ج'],
    ['ش', 'س', 'ي', 'ب', 'ل', 'ا', 'ت', 'ن', 'م', 'ك', 'ط'],
    ['ئ', 'ء', 'ؤ', 'ر', 'ى', 'ة', 'و', 'ز', 'ظ', 'د', 'ذ']
  ];
  readonly variants = [['أ', 'إ', 'آ', 'ٱ', 'َ', 'ُ', 'ِ'], ['ْ', 'ّ', 'ً', 'ٌ', 'ٍ', 'ٰ', 'ـ']];
}
