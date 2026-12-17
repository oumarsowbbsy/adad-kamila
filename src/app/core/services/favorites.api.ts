import {Injectable, inject} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {AbjadSystem, CalculationResult} from '../models/calculation.models';
import {PublishedCategory, PublishedCorrespondence, SearchFilters} from '../../features/reverse-search/reverse-search.api';

export type FavoriteKind = 'NUMBER' | 'TEXT' | 'CALCULATION' | 'RESULT' | 'SEARCH';
export interface FavoriteCreate {
  filters?: SearchFilters;
  kind: FavoriteKind; title?: string; value?: number; text?: string; system: AbjadSystem; resultId?: string; categories?: PublishedCategory[];
}
export interface Favorite {
  id: string; kind: FavoriteKind; title: string; available: boolean; createdAt: string;
  data: {system: AbjadSystem; value: number; text?: string; resultId?: string; categories?: PublishedCategory[]; filters?: SearchFilters; calculation?: CalculationResult; result?: PublishedCorrespondence};
}
export interface FavoritesPage { items: Favorite[]; nextPage: number | null; }
@Injectable({providedIn: 'root'})
export class FavoritesApi {
  private readonly http = inject(HttpClient);
  list(page = 0) { return this.http.get<FavoritesPage>('/api/v1/favorites', {params: {page}}); }
  save(request: FavoriteCreate) { return this.http.post<Favorite>('/api/v1/favorites', request); }
  remove(id: string) { return this.http.delete<void>(`/api/v1/favorites/${encodeURIComponent(id)}`); }
}
