import {Injectable, inject} from '@angular/core';
import {HttpClient} from '@angular/common/http';

export type SupportCategory = 'QUESTION' | 'TECHNICAL' | 'ACCOUNT' | 'PAYMENT' | 'CORRECTION' | 'RESULT_REPORT';
export type SupportReason = 'INCORRECT_VALUE' | 'INCORRECT_TEXT' | 'INCORRECT_SOURCE' | 'INCORRECT_CORRESPONDENCE' | 'NORMALIZATION' | 'OTHER';
export type SupportStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export interface ReportContext {
  kind: 'PUBLISHED' | 'CALCULATION'; resultId?: string | null; system?: string; text?: string;
  observedValue?: number | null; calculatedValue?: number | null; systemVersion?: string | null; normalizationVersion?: string | null;
}
export interface SupportPrefill { category: SupportCategory; subject: string; context: ReportContext; }
export interface SupportCreate { category: SupportCategory; reason: SupportReason | null; subject: string; message: string; context: ReportContext | null; }
export interface SupportTicket {
  id: string; category: SupportCategory; reason: SupportReason | null; subject: string; context: ReportContext | null;
  status: SupportStatus; revision: number; createdAt: string; updatedAt: string;
}
export interface SupportMessage { author: 'USER' | 'ADMIN'; body: string; status: SupportStatus; revision: number; createdAt: string; }
export interface SupportDetails { ticket: SupportTicket; messages: SupportMessage[]; }
export interface SupportPage { items: SupportTicket[]; nextPage: number | null; }
export const supportCategories: Record<SupportCategory, string> = {
  QUESTION: 'Question générale', TECHNICAL: 'Problème technique', ACCOUNT: 'Compte et connexion',
  PAYMENT: 'Problème de paiement', CORRECTION: 'Demande de correction', RESULT_REPORT: 'Erreur sur un résultat'
};
export const supportReasons: Record<SupportReason, string> = {
  INCORRECT_VALUE: 'Valeur incorrecte', INCORRECT_TEXT: 'Texte incorrect', INCORRECT_SOURCE: 'Source incorrecte',
  INCORRECT_CORRESPONDENCE: 'Istikhradj incorrect', NORMALIZATION: 'Problème de normalisation', OTHER: 'Autre'
};
export const supportStatuses: Record<SupportStatus, string> = {
  OPEN: 'Ouverte', IN_PROGRESS: 'En cours de traitement', RESOLVED: 'Résolue', CLOSED: 'Clôturée'
};

@Injectable({providedIn: 'root'})
export class SupportApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/v1/support';
  list(page = 0) { return this.http.get<SupportPage>(this.base, {params: {page}}); }
  get(id: string) { return this.http.get<SupportDetails>(`${this.base}/${encodeURIComponent(id)}`); }
  create(request: SupportCreate) { return this.http.post<SupportDetails>(this.base, request); }
  reply(ticket: SupportTicket, message: string) {
    return this.http.post<SupportDetails>(`${this.base}/${encodeURIComponent(ticket.id)}/messages`, {revision: ticket.revision, message});
  }
}
