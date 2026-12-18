import {Injectable, effect, inject, signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';

/** Offre : demande par WhatsApp, lien PayPal.me et/ou transfert Wave / Orange Money (champ vide = moyen non proposé). */
export interface SubscriptionOffer { enabled: boolean; whatsappNumber: string; durationMonths: number; priceLabel: string; paypalMeUrl?: string; mobileMoneyNumber?: string;
  /** Lien https://revolut.me/… ; destinataire Wero (numéro en chiffres avec indicatif, ou adresse e-mail). */
  revolutMeUrl?: string; weroRecipient?: string; }
export type RequestChannel = 'WHATSAPP' | 'PAYPAL_ME' | 'MOBILE_MONEY' | 'REVOLUT' | 'WERO';
/** freePeriod : Premium offert par l'administrateur, sans abonnement payé : l'utilisateur peut s'abonner. */
export interface SubscriptionStatus { premium: boolean; endsAt: string | null; reference: string; offer: SubscriptionOffer; freePeriod?: boolean; }

@Injectable({providedIn: 'root'})
export class SubscriptionApi {
  private readonly http = inject(HttpClient);
  /**
   * Site ouvert depuis l'application iPhone : jeton limité à l'abonnement du compte de l'application (1 h).
   * Tant qu'il est présent, le statut et les demandes passent par lui, sans connexion. Gardé pour l'onglet
   * (retour de WhatsApp ou de PayPal).
   */
  readonly handoff = signal<SubscriptionHandoff | null>(readHandoff());
  private readonly persist = effect(() => writeHandoff(this.handoff()));

  status() {
    const h = this.handoff();
    return h ? this.http.get<SubscriptionStatus>('/api/v1/subscription/handoff', {headers: {[HANDOFF_HEADER]: h.token}})
      : this.http.get<SubscriptionStatus>('/api/v1/subscription');
  }
  offer() { return this.http.get<SubscriptionOffer>('/api/v1/subscription/offer'); }
  /** Signale la demande au propriétaire (cloche du back-office) quand l'utilisateur ouvre WhatsApp ou PayPal.me. */
  request(channel: RequestChannel) {
    const h = this.handoff();
    return h ? this.http.post<void>('/api/v1/subscription/handoff/request', {channel}, {headers: {[HANDOFF_HEADER]: h.token}})
      : this.http.post<void>('/api/v1/subscription/request', {channel});
  }
  /** Application connectée : code à usage unique (5 min) pour ouvrir le paiement sur le site. */
  createHandoff() { return this.http.post<{code: string}>('/api/v1/subscription/handoff', {}); }
  /** Site : échange le code contre le jeton d'abonnement. */
  openHandoff(code: string) { return this.http.post<{token: string; email: string}>('/api/v1/subscription/handoff/open', {code}); }
}

export interface SubscriptionHandoff { token: string; email: string; expiresAt: number; }
const HANDOFF_HEADER = 'X-Adad-Handoff';
const HANDOFF_KEY = 'adad-subscription-handoff';
function readHandoff(): SubscriptionHandoff | null {
  try {
    const h = JSON.parse(sessionStorage.getItem(HANDOFF_KEY) ?? 'null') as SubscriptionHandoff | null;
    return h?.token && h.expiresAt > Date.now() ? h : null;
  } catch { return null; }
}
function writeHandoff(h: SubscriptionHandoff | null): void {
  try { if (h) sessionStorage.setItem(HANDOFF_KEY, JSON.stringify(h)); else sessionStorage.removeItem(HANDOFF_KEY); } catch { /* stockage indisponible */ }
}

/**
 * Lien WhatsApp avec un message pré-rempli : le code de référence permet au propriétaire de retrouver
 * le compte dans le back-office, même sans l'email.
 */
export function whatsappLink(number: string, message: string): string {
  return `https://wa.me/${encodeURIComponent(number)}?text=${encodeURIComponent(message)}`;
}
