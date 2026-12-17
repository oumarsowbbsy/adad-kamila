import {Injectable, inject} from '@angular/core';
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
  status() { return this.http.get<SubscriptionStatus>('/api/v1/subscription'); }
  offer() { return this.http.get<SubscriptionOffer>('/api/v1/subscription/offer'); }
  /** Signale la demande au propriétaire (cloche du back-office) quand l'utilisateur ouvre WhatsApp ou PayPal.me. */
  request(channel: RequestChannel) { return this.http.post<void>('/api/v1/subscription/request', {channel}); }
}

/**
 * Lien WhatsApp avec un message pré-rempli : le code de référence permet au propriétaire de retrouver
 * le compte dans le back-office, même sans l'email.
 */
export function whatsappLink(number: string, message: string): string {
  return `https://wa.me/${encodeURIComponent(number)}?text=${encodeURIComponent(message)}`;
}
