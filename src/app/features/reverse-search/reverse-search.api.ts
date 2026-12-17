/** GUEST : invité · ACCOUNT : compte sans Premium · PREMIUM / ADMIN : illimité · OPEN : limite désactivée. */
export type ReverseSearchAccess = 'GUEST' | 'ACCOUNT' | 'PREMIUM' | 'ADMIN' | 'OPEN';
export interface ReverseSearchQuotaStatus { unlimited: boolean; remaining: number | null; limit?: number | null; access?: ReverseSearchAccess; }
import {Injectable, inject} from '@angular/core';
import {HttpClient, HttpResponse} from '@angular/common/http';
import {Observable} from 'rxjs';

export type PublishedCategory = 'TALSAM' | 'ALLAH_NAMES' | 'PROPHET_NAMES' | 'SALAWAT' | 'QURAN' | 'INVOCATIONS' | 'WORDS' | 'COMBINATIONS';
/** Toutes les catégories publiées : la recherche mobile les interroge toujours ensemble. */
export const ALL_PUBLISHED_CATEGORIES: readonly PublishedCategory[] = ['TALSAM', 'ALLAH_NAMES', 'PROPHET_NAMES', 'SALAWAT', 'QURAN', 'INVOCATIONS', 'WORDS', 'COMBINATIONS'];
export interface SearchFilters {quranLevels?: string[]; origin?: string; representation?: string; sourceId?: string;}
export interface PublishedTraceability {
  method: string; validation: string; publishedAt: string;
  entries: {id: string; original: string; normalized: string; value: number; letterCount: number; revision: number; version: number;
    profile: {system: string; system_version: string; normalization_version: string};
    status: string; editorialStatus: string; origin: string;
    source: {id?: string; reference: string; type: string; title?: string; author?: string; document?: string; page?: string; date?: string; edition?: string; license?: string; version?: string};
    translationFr?: string; translationEn?: string; translationAr?: string; transliteration?: string; functionalCategory?: string; warning?: string;
    quran?: {surah: number; from: number; to: number; wordFrom?: number; wordTo?: number; level: string; representation: string};
  }[];
}

export interface PublishedCorrespondence {
  id: string;
  value: number;
  category: PublishedCategory;
  payload: {
    traceability?: PublishedTraceability;
    original: string;
    calculation?: string;
    type?: string;
    sensitive?: boolean;
    hasMultipliers?: boolean;
    components?: {id: string; text: string; unitValue: number; multiplier: number}[];
    /** Classification calculée par le serveur (recherche inverse mobile). */
    classification?: Classification;
    /** Talsam : nombre d'istikhradj consultables (mots de même valeur, noms × n). */
    istikhradjCount?: number;
  };
}

/**
 * Istikhradj d'un talsam : sa valeur × multiplicateur donne la valeur du talsam,
 * ou, pour une somme, la somme de ses termes (a + b + …) la donne.
 */
export interface PublishedIstikhradj {
  id: string;
  text: string;
  value: number;
  multiplier: number;
  category: PublishedCategory;
  terms?: {text: string; value: number; multiplier: number; category: PublishedCategory}[];
}

/**
 * Classification des résultats par type de correspondance (CDC §16) : élément exact
 * par catégorie, multiplication d'un élément, combinaison de noms, coranique ou mixte.
 */
export type Classification = 'TALSAM' | 'ALLAH_NAMES' | 'PROPHET_NAMES' | 'SALAWAT' | 'QURAN' | 'INVOCATIONS' | 'WORDS' | 'EXPRESSIONS'
  | 'COMBINATION' | 'MULTIPLICATION' | 'NAME_COMBINATION' | 'QURAN_COMBINATION' | 'MIXED_COMBINATION';
/** Ordre de présentation : éléments exacts, puis combinaisons de noms (Asmaou'l Housna) avant le reste. */
export const CLASSIFICATIONS: readonly Classification[] = ['TALSAM', 'ALLAH_NAMES', 'PROPHET_NAMES', 'SALAWAT', 'QURAN', 'INVOCATIONS', 'WORDS',
  'EXPRESSIONS', 'NAME_COMBINATION', 'COMBINATION', 'MULTIPLICATION', 'QURAN_COMBINATION', 'MIXED_COMBINATION'];
export type EngineCategory = 'ALLAH_NAMES' | 'PROPHET_NAMES' | 'SALAWAT' | 'QURAN' | 'INVOCATIONS' | 'WORDS' | 'EXPRESSIONS' | 'COMBINATIONS';

export interface EngineResult {
  classification: Classification;
  type: 'EXACT' | 'MULTIPLIER' | 'SUM' | 'MIXED';
  value: number;
  expression: string;
  calculation: string;
  elementCount: number;
  components: {id: string; text: string; category: EngineCategory; unitValue: number; multiplier: number; sensitive?: boolean}[];
  known: {id: string; original: string; category: EngineCategory; sourceReference: string | null; sensitive?: boolean} | null;
}

export interface ClassifiedSearchResponse {
  value: number;
  system: 'maghrebin' | 'oriental';
  algorithmVersion: string;
  /** Exploration bornée : d'autres combinaisons peuvent exister. */
  truncated: boolean;
  factorPairs: {factor: number; multiplier: number}[];
  /** Correspondances enregistrées, avec leur fiche complète (sources, istikhradj, favori). */
  published: PublishedCorrespondence[];
  /** Combinaisons et correspondances calculées par le moteur, sans doublon avec les précédentes. */
  results: EngineResult[];
}

/** Recherche multi-nombres (Premium) : résultats de chaque nombre et éléments présents dans plusieurs d'entre eux. */
export interface MultiSearchResponse {
  system: 'maghrebin' | 'oriental';
  numbers: ClassifiedSearchResponse[];
}

@Injectable({providedIn: 'root'})
export class ReverseSearchApi {
  private readonly http = inject(HttpClient);

  /** {@code limit} : nombre de recherches gratuites réglé par l'administrateur, null si illimité. */
  getQuota(): Observable<ReverseSearchQuotaStatus> {
    return this.http.get<ReverseSearchQuotaStatus>('/api/v1/search/quota');
  }

  istikhradj(publicationId: string): Observable<PublishedIstikhradj[]> {
    return this.http.get<PublishedIstikhradj[]>(`/api/v1/search/istikhradj/${encodeURIComponent(publicationId)}`);
  }

  /** Recherche inverse complète (CDC §15–19) : correspondances enregistrées et combinaisons calculées. */
  search(value: number, system: 'maghrebin' | 'oriental'): Observable<HttpResponse<ClassifiedSearchResponse>> {
    return this.http.post<ClassifiedSearchResponse>('/api/v1/search/reverse', {value, system}, {observe: 'response'});
  }

  multi(values: number[], system: 'maghrebin' | 'oriental'): Observable<MultiSearchResponse> {
    return this.http.post<MultiSearchResponse>('/api/v1/search/reverse/multi', {values, system});
  }

}
