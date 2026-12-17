import { Injectable } from '@angular/core';
import {sanitizeArabicInput} from './arabic-text-edit';

export interface ArabicSanitizationResult {
  readonly value: string;
  readonly removedInvalidCharacters: boolean;
}

@Injectable({ providedIn: 'root' })
export class ArabicInputValidator {
  sanitize(input: string): ArabicSanitizationResult {
    return sanitizeArabicInput(input);
  }
}
