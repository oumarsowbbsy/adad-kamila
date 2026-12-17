import {Injectable, inject} from '@angular/core';
import {HttpClient, HttpParams} from '@angular/common/http';
import {PublishedCategory} from '../../features/reverse-search/reverse-search.api';
import {AbjadSystem} from '../models/calculation.models';

export interface SearchHistoryEntry {
  id: string;
  kind: 'REVERSE_SEARCH' | 'CALCULATION';
  value: number;
  text: string | null;
  normalized: string | null;
  system: AbjadSystem;
  systemVersion: string | null;
  mode: string | null;
  normalizationVersion: string | null;
  categories: PublishedCategory[];
  filters?: import('../../features/reverse-search/reverse-search.api').SearchFilters;
  resultCount: number | null;
  createdAt: string;
}

export interface SearchHistoryPage { items: SearchHistoryEntry[]; nextCursor: string | null; }

@Injectable({providedIn: 'root'})
export class SearchHistoryApi {
  private readonly http = inject(HttpClient);
  list(before: string | null = null) {
    let params = new HttpParams().set('size', 20);
    if (before !== null) params = params.set('before', before);
    return this.http.get<SearchHistoryPage>('/api/v1/history', {params});
  }
  delete(id: string) { return this.http.delete<void>(`/api/v1/history/${encodeURIComponent(id)}`); }
  clear() { return this.http.delete<void>('/api/v1/history'); }
}
