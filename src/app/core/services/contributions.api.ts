import {Injectable, inject} from '@angular/core';
import {HttpClient, HttpParams} from '@angular/common/http';

export type ContributionStatus = 'PENDING' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'NEEDS_CORRECTION' | 'ARCHIVED';
export type ContributionType = 'ALLAH_NAMES' | 'PROPHET_NAMES' | 'SALAWAT' | 'INVOCATIONS' | 'QURAN' | 'WORDS' | 'EXPRESSIONS' | 'TALSAM';
export interface ContributionContent {
  declaredValue: number; text: string; type: ContributionType; system: 'maghrebin' | 'oriental';
  sourceReference: string | null; comment: string | null;
  surahNumber: number | null; ayahFrom: number | null; ayahTo: number | null;
}
export interface Contribution {
  id: string; ownerId: string; content: ContributionContent; normalized: string; calculatedValue: number;
  profile: {system: string; system_version: string; mode: string; normalization_version: string};
  status: ContributionStatus; reviewComment: string; revision: number;
  knowledgeEntryId: string | null; publishedId: string | null;
  proofName: string | null; proofType: string | null; proofSize: number | null;
  createdAt: string; updatedAt: string;
}
export interface ContributionEvent {
  action: string; previousStatus: ContributionStatus | null; status: ContributionStatus;
  comment: string; revision: number; createdAt: string;
}
export interface ContributionDetails { entry: Contribution; events: ContributionEvent[]; }
export interface ContributionPage { items: Contribution[]; nextPage: number | null; }
export const contributionStatuses: Record<ContributionStatus, string> = {
  PENDING: 'En attente', UNDER_REVIEW: 'En cours d’examen', APPROVED: 'Approuvée', REJECTED: 'Rejetée',
  NEEDS_CORRECTION: 'Correction demandée', ARCHIVED: 'Archivée'
};
export const contributionTypes: Record<ContributionType, string> = {
  ALLAH_NAMES: 'Nom d’Allah', PROPHET_NAMES: 'Nom du Prophète ﷺ', SALAWAT: 'Salat Alan Naby ﷺ', INVOCATIONS: 'Invocation', QURAN: 'Passage coranique', WORDS: 'Mot', EXPRESSIONS: 'Expression', TALSAM: 'Talsam'
};

@Injectable({providedIn: 'root'})
export class ContributionsApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/v1/contributions';
  list(page = 0) { return this.http.get<ContributionPage>(this.base, {params: {page}}); }
  get(id: string) { return this.http.get<ContributionDetails>(`${this.base}/${encodeURIComponent(id)}`); }
  submit(content: ContributionContent, proof: File | null) {
    return this.http.post<ContributionDetails>(this.base, this.body(content, proof));
  }
  revise(entry: Contribution, content: ContributionContent, proof: File | null, removeProof: boolean) {
    const params = new HttpParams().set('revision', entry.revision).set('removeProof', removeProof);
    return this.http.put<ContributionDetails>(`${this.base}/${encodeURIComponent(entry.id)}`, this.body(content, proof), {params});
  }
  proof(id: string) { return this.http.get(`${this.base}/${encodeURIComponent(id)}/proof`, {responseType: 'blob'}); }
  private body(content: ContributionContent, proof: File | null) {
    const body = new FormData();
    body.append('content', new Blob([JSON.stringify(content)], {type: 'application/json'}));
    if (proof) body.append('proof', proof);
    return body;
  }
}
