import {inject, Injectable} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable} from 'rxjs';

export interface KnowledgeEntry {
  id: string;
  kind: string;
  text: string | null;
  payload: Record<string, unknown>;
}

export interface AbjadValueGroup {
  system: string;
  mode: string;
  value: number;
  principal: KnowledgeEntry;
  istikhradj: KnowledgeEntry[];
  totalIstikhradj: number;
  page: number;
  size: number;
}

@Injectable({providedIn: 'root'})
export class ValueGroupService {
  private readonly apiUrl = '/api/v1';
  private readonly http = inject(HttpClient)

  get(
    system: string,
    value: number,
    mode = 'standard',
    page = 0,
    size = 20
  ): Observable<AbjadValueGroup> {
    return this.http.get<AbjadValueGroup>(
      `${this.apiUrl}/knowledge/value-groups/${encodeURIComponent(system)}/${value}`,
      {params: {mode, page, size}}
    );
  }

  choosePrincipal(
    system: string,
    value: number,
    entryId: string,
    mode = 'standard'
  ): Observable<void> {
    return this.http.put<void>(
      `${this.apiUrl}/admin/knowledge/value-groups/${encodeURIComponent(system)}/${value}/primary`,
      {entryId},
      {params: {mode}}
    );
  }
}
