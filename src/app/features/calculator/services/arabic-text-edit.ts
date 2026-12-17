export interface TextEdit { text: string; caret: number; }

export function sanitizeArabicInput(input: string): {value: string; removedInvalidCharacters: boolean} {
  const normalized = input.normalize('NFC').replace(/[\p{P}<>]+/gu, ' ').replace(/\s+/gu, ' ');
  const value = normalized.replace(/[^ءآأؤإئابتثجحخدذرزسشصضطظعغفقكلمنهويىةٱ\u0640\u064B-\u065F\u0670\u06D6-\u06ED\uFB50-\uFDFF\uFE70-\uFEFF ]/gu, '');
  return {value, removedInvalidCharacters: value !== normalized};
}

export function replaceSelection(text: string, start: number, end: number, insertion: string): TextEdit {
  start = Math.max(0, Math.min(start, text.length));
  end = Math.max(start, Math.min(end, text.length));
  return {text: text.slice(0, start) + insertion + text.slice(end), caret: start + insertion.length};
}

export function deleteSelection(text: string, start: number, end: number): TextEdit {
  if (start !== end) return replaceSelection(text, start, end, '');
  const previous = Array.from(text.slice(0, start)).at(-1);
  return replaceSelection(text, Math.max(0, start - (previous?.length ?? 0)), start, '');
}
