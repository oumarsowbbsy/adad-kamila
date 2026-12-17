import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonButton, IonContent, IonHeader, IonSpinner, IonTitle, IonToolbar } from '@ionic/angular/standalone';
import {
  ReverseKind, ReverseRequest, ReverseResponse, ReverseResult,
  ReverseSearchApi
} from './reverse-search.api';

@Component({
  standalone: true,
  selector: 'app-reverse-search',
  templateUrl: './reverse-search.page.html',
  styleUrls: ['./reverse-search.page.scss'],
  imports: [CommonModule, FormsModule, IonButton, IonContent, IonHeader, IonSpinner, IonTitle, IonToolbar]
})
export class ReverseSearchPage {
  private readonly api = inject(ReverseSearchApi);
  private readonly valueGroupService = inject(ValueGroupService);
  numberValue: number | null = 644;
  system = 'maghrebin';
  systemVersion = '1.0';
  normalizationVersion = '1.0';
  maxElements = 5;
  maxMultiplier = 10;
  maxResults = 50;
  maxCandidates = 150;
  selectedTypes: ReverseKind[] = [];
  readonly kinds: ReverseKind[] = ['KNOWN_CORRESPONDENCE', 'NAME', 'WORD', 'SEGMENT', 'VERSE', 'EXPRESSION', 'TALSAM', 'SURAH'];
  response: ReverseResponse | null = null;
  loading = false;
  errorMessage = '';

  hasType(kind: ReverseKind): boolean { return this.selectedTypes.includes(kind); }
  toggleType(kind: ReverseKind): void {
    this.selectedTypes = this.hasType(kind)
      ? this.selectedTypes.filter(x => x !== kind) : [...this.selectedTypes, kind];
  }

  search(): void {
    const value = this.numberValue;
    if (value == null || !Number.isSafeInteger(value) || value < 0) {
      this.errorMessage = 'Saisis un entier positif ou nul.';
      return;
    }
    const request: ReverseRequest = {
      value,
      system: this.system,
      system_version: this.systemVersion,
      mode: 'standard',
      normalization_version: this.normalizationVersion,
      types: this.selectedTypes,
      max_elements: this.maxElements,
      max_multiplier: this.maxMultiplier,
      max_candidates: this.maxCandidates,
      max_results: this.maxResults
    };
    this.loading = true;
    this.errorMessage = '';
    this.response = null;
    this.api.search(request).subscribe({
      next: response => { this.response = response; this.loading = false; },
      error: error => {
        this.loading = false;
        this.errorMessage = error?.status === 401 ? 'Connecte-toi pour lancer la recherche.'
          : error?.status === 503 ? 'Recherche temporairement indisponible.'
          : 'La recherche a échoué. Vérifie le nombre et le profil.';
      }
    });
  }

  isExact(result: ReverseResult): boolean { return result.type === 'EXACT'; }

  copyResult(result: ReverseResult): void {
    const text = `${result.value} = ${result.expression}\n${result.calculation}`;
    void navigator.clipboard?.writeText(text);
  }
}
