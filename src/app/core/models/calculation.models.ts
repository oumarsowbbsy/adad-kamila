export type AbjadSystem = 'maghrebin' | 'oriental';

export interface CalculateAbjadRequest {
  text: string;
  system: AbjadSystem;
  mode: string;
}

export interface CalculationResult {
  original: string;
  normalized: string;
  value: number;
  system: string;
  system_version: string;
  mode: string;
  letter_count: number;
  letters: LetterDetail[];
}

export interface LetterDetail {
  character: string;
  value: number;
}
