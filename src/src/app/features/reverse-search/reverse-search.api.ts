import { Injectable, InjectionToken, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

/** Utiliser la même racine API et le même intercepteur JWT que les autres appels. */
export const REVERSE_SEARCH_URL = new InjectionToken<string>('REVERSE_SEARCH_URL', {
  providedIn: 'root',
  factory: () => '/api/v1/search/advanced'
});

export type ReverseKind =
  | 'KNOWN_CORRESPONDENCE' | 'NAME' | 'WORD' | 'SEGMENT' | 'VERSE'
  | 'EXPRESSION' | 'TALSAM' | 'SURAH';
export type ReverseResultType = 'EXACT' | 'MULTIPLIER' | 'SUM' | 'MIXED';
export type ReverseConfidence = 'A_VERIFIED' | 'C_GENERATED';

export interface SourceRef {
  type: string;
  reference: string;
  author?: string | null;
  document?: string | null;
  page?: string | null;
  date?: string | null;
}
export interface AbjadProfile {
  system: string;
  system_version: string;
  mode: string;
  normalization_version: string;
}
export interface ReversePart {
  id: string;
  text: string;
  kind: ReverseKind;
  unitValue: number;
  multiplier: number;
  source: SourceRef;
}
export interface KnownEntry {
  id: string;
  original: string;
  normalized: string;
  value: number;
  kind: ReverseKind;
  status: string;
  source: SourceRef;
  provenance: string;
  profile: AbjadProfile;
}
export interface ReverseResult {
  type: ReverseResultType;
  confidence: ReverseConfidence;
  value: number;
  expression: string;
  components: ReversePart[];
  known: KnownEntry | null;
  calculation: string;
  elementCount: number;
}
export interface ReverseResponse {
  value: number;
  profile: AbjadProfile;
  factorPairs: { factor: number; multiplier: number }[];
  results: ReverseResult[];
  exactCandidatesChecked: number;
  catalogCandidatesChecked: number;
  truncated: boolean;
  exactNextCursor: string | null;
  algorithmVersion: string;
}
export interface ReverseRequest extends AbjadProfile {
  value: number;
  types: ReverseKind[];
  max_elements: number;
  max_multiplier: number;
  max_candidates: number;
  max_results: number;
}

@Injectable({ providedIn: 'root' })
export class ReverseSearchApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(REVERSE_SEARCH_URL);

  search(request: ReverseRequest): Observable<ReverseResponse> {
    return this.http.post<ReverseResponse>(this.url, request);
  }
}
