import {Component, ElementRef, HostListener, OnDestroy, OnInit, computed, effect, inject, signal, viewChild} from '@angular/core';
import {IonButton, IonSpinner} from '@ionic/angular';
import {firstValueFrom} from 'rxjs';
import {AuthService} from '../../core/services/auth.service';
import {LanguageService} from '../../core/services/language.service';
import {RequestChannel, SubscriptionApi, SubscriptionOffer, SubscriptionStatus, whatsappLink} from '../../core/services/subscription.api';
import {TranslatePipe} from '../../core/i18n/translation-pipes';
import {legalUrl} from '../../core/legal';
import {SubscriptionPage, SUBSCRIBE_OUTSIDE_APP} from '../../core/subscription-page';

/** Ajoute « FCFA » à un tarif composé uniquement de chiffres (espaces, points ou virgules de milliers acceptés). */
export function priceWithCurrency(label: string, format: (value: number) => string): string {
  const text = label.trim();
  if (!/^\d[\d\s.,\u00a0\u202f]*$/.test(text)) return text;
  const amount = Number(text.replace(/[^\d]/g, ''));
  return Number.isSafeInteger(amount) ? `${format(amount)} FCFA` : text;
}

/** Moyen proposé dans le panneau de paiement. Wave et Orange Money partagent le même numéro de transfert ; Wero a son propre destinataire. */
export type PaymentMethod = 'wave' | 'orange' | 'wero' | 'revolut' | 'paypal' | 'whatsapp';
export interface MethodTile { id: PaymentMethod; name: string; hint: string; icon: string; }

/** Moyens de paiement configurés par l'administrateur, dans l'ordre d'affichage. */
export function paymentMethodTiles(offer: SubscriptionOffer): MethodTile[] {
  const tiles: MethodTile[] = [];
  if (offer.mobileMoneyNumber) {
    tiles.push({id: 'wave', name: 'Wave', hint: 'Transfert vers notre numéro', icon: 'assets/payment/wave.png'});
    tiles.push({id: 'orange', name: 'Orange Money', hint: 'Transfert vers notre numéro', icon: 'assets/payment/orange-money.svg'});
  }
  if (offer.weroRecipient) tiles.push({id: 'wero', name: 'Wero', hint: 'Depuis votre application bancaire', icon: 'assets/payment/wero.svg'});
  if (offer.revolutMeUrl) tiles.push({id: 'revolut', name: 'Revolut', hint: 'Paiement par lien Revolut', icon: 'assets/payment/revolut.svg'});
  if (offer.paypalMeUrl) tiles.push({id: 'paypal', name: 'PayPal', hint: 'Carte bancaire ou compte PayPal', icon: 'assets/payment/paypal.svg'});
  // Tout autre moyen (virement, espèces…) : message WhatsApp préparé, le propriétaire indique la marche à suivre.
  if (offer.whatsappNumber) tiles.push({id: 'whatsapp', name: 'Autre moyen de paiement', hint: 'Virement, espèces… nous vous guidons sur WhatsApp', icon: 'assets/payment/whatsapp.svg'});
  return tiles;
}

/** Demande d'abonnement faite avant la connexion : le panneau de paiement s'ouvre au retour (30 min au plus). */
const INTENT_KEY = 'adad-premium-intent';
export function rememberPremiumIntent(): void {
  try { localStorage.setItem(INTENT_KEY, String(Date.now())); } catch { /* stockage indisponible */ }
}
/** Demande en attente, sans la consommer : la page d'accueil ouvre alors « Mon compte ». */
export function hasPremiumIntent(): boolean {
  try { const at = Number(localStorage.getItem(INTENT_KEY)); return at > 0 && Date.now() - at < 30 * 60_000; } catch { return false; }
}
function takePremiumIntent(): boolean {
  try {
    const at = Number(localStorage.getItem(INTENT_KEY));
    localStorage.removeItem(INTENT_KEY);
    return at > 0 && Date.now() - at < 30 * 60_000;
  } catch { return false; }
}

/**
 * Carte Premium compacte (statut, compte à rebours, bouton unique) et panneau de paiement en deux étapes :
 * récapitulatif + CGV + choix du moyen, puis instructions détaillées du moyen choisi. Activation manuelle par le
 * propriétaire après réception du paiement (pas d'API Wave / Orange Money sans code marchand).
 */
@Component({
  selector: 'app-subscription-card', standalone: true, imports: [IonButton, IonSpinner, TranslatePipe],
  template: `
    <section class="premium" [class.active]="status()?.premium" [attr.aria-label]="'Abonnement Premium' | translate">
      @if (loading()) { <ion-spinner name="dots"></ion-spinner> }
      @else if (failed()) {
        <p role="alert">{{ 'Impossible de charger votre abonnement.' | translate }}</p>
        <ion-button fill="outline" size="small" (click)="load()">{{ 'Actualiser' | translate }}</ion-button>
      } @else if (status(); as s) {
        @if (s.premium) {
          <div class="head"><span class="badge">{{ s.freePeriod ? ('★ Premium offert' | translate) : '★ Premium' }}</span><span class="until">{{ (s.freePeriod ? 'Accès offert jusqu’au {0}.' : 'Premium actif jusqu’au {0}.') | translate:[endDate()] }}</span></div>
          @let days = daysLeft();
          @if (days !== null) {
            <div class="meter" [class.expiring]="days < 30" aria-hidden="true"><span [style.width.%]="progress()"></span></div>
            @if (days > 0) {
              <p class="countdown" [class.expiring]="days < 30" role="status">
                {{ (s.freePeriod ? 'Il reste {0} jour(s) de période offerte.' : days < 30 ? 'Votre abonnement expire bientôt : il reste {0} jour(s). Pensez à le renouveler.' : 'Il reste {0} jour(s) d’abonnement.') | translate:[days] }}
              </p>
            } @else {
              <p class="countdown expiring" role="status">{{ (s.freePeriod ? 'Votre période offerte se termine aujourd’hui.' : 'Votre abonnement expire aujourd’hui. Pensez à le renouveler.') | translate }}</p>
            }
          }
        } @else {
          <p class="eyebrow">{{ 'Abonnement Premium' | translate }}</p>
          <h3>{{ 'Débloquez toute la recherche' | translate }}</h3>
        }
        @if (methods().length) {
          @if (!paid()) {
            @if (s.freePeriod) { <p class="eyebrow">{{ 'Continuez après votre période offerte' | translate }}</p> }
            @if (price()) { <p class="price">{{ price() }}</p> }
            <p class="per">{{ '{0} mois · paiement unique' | translate:[s.offer.durationMonths] }}</p>
            <ul class="perks">
              <li>{{ 'Recherche inverse illimitée' | translate }}</li>
              <li>{{ 'Recherche multi-nombres' | translate }}</li>
              <li>{{ 'Sans publicité' | translate }}</li>
              <li>{{ 'Sans renouvellement automatique' | translate }}</li>
            </ul>
          }
          <ion-button class="cta" expand="block" [fill]="paid() ? 'outline' : 'solid'" (click)="open()">
            {{ (paid() ? (outside ? 'Renouveler sur le site' : 'Renouveler mon abonnement') : (outside ? 'S’abonner sur le site' : 'S’abonner')) | translate }}
          </ion-button>
          @if (outside) { <p class="outside-note">{{ 'La page d’abonnement s’ouvre dans votre navigateur. Connectez-vous avec le même compte.' | translate }}</p> }
        } @else if (!s.premium) {
          <p>{{ 'Pas d’abonnement actif.' | translate }}</p>
        }
        <p class="reference">{{ 'Votre code de référence : {0}' | translate:[s.reference] }}</p>
      }
    </section>

    @if (sheetOpen() && status(); as s) {
      <!-- Déplacé sous <body> à l'ouverture : voir sheetLayer. -->
      <div class="sheet-layer" #sheetLayer>
      <div class="backdrop" (click)="close()"></div>
      <div class="sheet" role="dialog" aria-modal="true" [attr.aria-label]="'Paiement de l’abonnement' | translate">
        <header>
          @if (method()) { <button type="button" class="icon-button back" (click)="method.set(null)" [attr.aria-label]="'Retour' | translate">‹</button> }
          <h3>{{ (method() ? tileTitle() : (paid() ? 'Renouveler mon abonnement' : 'S’abonner à Premium')) | translate:[tile()?.name] }}</h3>
          <button type="button" class="icon-button" (click)="close()" [attr.aria-label]="'Fermer' | translate">✕</button>
        </header>

        @if (!method()) {
          <div class="summary">
            <div><strong class="big">{{ price() || ('Abonnement Premium' | translate) }}</strong>
              <small>{{ '{0} mois · paiement unique' | translate:[s.offer.durationMonths] }}</small></div>
            <p>{{ 'Accès Premium pendant {0} mois : recherche inverse illimitée et recherche multi-nombres.' | translate:[s.offer.durationMonths] }}</p>
            <p class="muted">{{ 'Paiement unique, sans renouvellement automatique : à l’échéance, l’accès prend fin et vous pouvez le prolonger par un nouveau paiement.' | translate }}</p>
          </div>
          <label class="cgv">
            <input type="checkbox" [checked]="cgvAccepted()" (change)="cgvAccepted.set($any($event.target).checked)">
            <span>{{ 'J’ai lu les conditions générales de vente et je demande l’accès immédiat au service, en renonçant à mon droit de rétractation.' | translate }}
              <a [href]="cgvUrl" target="_blank" rel="noopener">{{ 'Lire les conditions générales de vente' | translate }}</a></span>
          </label>
          <p class="choose">{{ 'Choisissez votre moyen de paiement' | translate }}</p>
          <div class="methods">
            @for (m of methods(); track m.id) {
              <button type="button" class="method" [attr.data-method]="m.id" [disabled]="!cgvAccepted()" (click)="choose(m.id)">
                <img [src]="m.icon" alt="" width="40" height="40">
                <span class="label"><strong>{{ m.name | translate }}</strong><small>{{ m.hint | translate }}</small></span>
                <span class="chevron" aria-hidden="true">›</span>
              </button>
            }
          </div>
          @if (!cgvAccepted()) { <p class="hint">{{ 'Cochez la case ci-dessus pour continuer vers le paiement.' | translate }}</p> }
        } @else if (method() === 'wave' || method() === 'orange' || method() === 'wero') {
          @let recipient = method() === 'wero' ? s.offer.weroRecipient! : s.offer.mobileMoneyNumber!;
          @let byEmail = recipient.includes('@');
          <div class="brand" [attr.data-method]="method()"><img [src]="tile()!.icon" alt="" width="44" height="44">
            <div><small>{{ 'Montant à envoyer' | translate }}</small><strong class="big">{{ price() || '—' }}</strong></div></div>
          <ol class="steps">
            <li><span class="n">1</span><div>{{ (method() === 'wero'
                ? (byEmail ? 'Ouvrez Wero (ou votre application bancaire) et envoyez le montant à cette adresse :' : 'Ouvrez Wero (ou votre application bancaire) et envoyez le montant à ce numéro :')
                : 'Ouvrez {0} et envoyez le montant à ce numéro :') | translate:[tile()!.name] }}
              <div class="copy-row"><strong class="mono" [class.email]="byEmail" dir="ltr">{{ byEmail ? recipient : phone(recipient) }}</strong>
                <button type="button" class="copy" (click)="copy(byEmail ? recipient : '+' + recipient, 'number')">{{ (copied() === 'number' ? 'Copié' : 'Copier') | translate }}</button></div></div></li>
            <li><span class="n">2</span><div>{{ 'Faites une capture d’écran du reçu de transfert.' | translate }}</div></li>
            <li><span class="n">3</span><div>{{ 'Envoyez-nous la capture avec votre code :' | translate }}
              <div class="copy-row"><strong class="mono">{{ s.reference }}</strong>
                <button type="button" class="copy" (click)="copy(s.reference, 'reference')">{{ (copied() === 'reference' ? 'Copié' : 'Copier') | translate }}</button></div></div></li>
          </ol>
          @if (s.offer.whatsappNumber) {
            <ion-button class="proof" expand="block" color="success" [href]="proofLink()" target="_blank" rel="noopener">
              <img src="assets/payment/whatsapp.svg" alt="" width="22" height="22" slot="start">{{ 'Envoyer la preuve sur WhatsApp' | translate }}
            </ion-button>
          } @else {
            <p>{{ 'Envoyez la capture depuis Aide, Nouvelle demande.' | translate }}</p>
          }
          <p class="note">{{ 'Votre abonnement est activé dès vérification du paiement. Vous recevez une notification.' | translate }}</p>
        } @else if (method() === 'paypal') {
          <div class="brand" data-method="paypal"><img src="assets/payment/paypal.svg" alt="" width="44" height="44">
            <div><small>{{ 'Montant à payer' | translate }}</small><strong class="big">{{ price() || '—' }}</strong></div></div>
          <ol class="steps">
            <li><span class="n">1</span><div>{{ 'Votre code est copié automatiquement :' | translate }}
              <div class="copy-row"><strong class="mono">{{ s.reference }}</strong>
                <button type="button" class="copy" (click)="copy(s.reference, 'reference')">{{ (copied() === 'reference' ? 'Copié' : 'Copier') | translate }}</button></div></div></li>
            <li><span class="n">2</span><div>{{ 'Collez-le dans la note du paiement PayPal, puis validez.' | translate }}</div></li>
            <li><span class="n">3</span><div>{{ (s.offer.whatsappNumber ? 'Faites une capture d’écran du reçu de paiement et envoyez-la-nous sur WhatsApp.' : 'Faites une capture d’écran du reçu de paiement et envoyez-la depuis Aide, Nouvelle demande.') | translate }}</div></li>
          </ol>
          <ion-button class="paypal" expand="block" [href]="s.offer.paypalMeUrl" target="_blank" rel="noopener" (click)="copy(s.reference, 'reference')">
            {{ 'Payer avec PayPal' | translate }}
          </ion-button>
          @if (s.offer.whatsappNumber) {
            <ion-button class="proof" expand="block" color="success" [href]="proofLink()" target="_blank" rel="noopener">
              <img src="assets/payment/whatsapp.svg" alt="" width="22" height="22" slot="start">{{ 'Envoyer la preuve sur WhatsApp' | translate }}
            </ion-button>
          }
          <p class="note">{{ 'Votre abonnement est activé dès réception du paiement. Vous recevez une notification.' | translate }}</p>
        } @else if (method() === 'revolut') {
          <div class="brand" data-method="revolut"><img src="assets/payment/revolut.svg" alt="" width="44" height="44">
            <div><small>{{ 'Montant à payer' | translate }}</small><strong class="big">{{ price() || '—' }}</strong></div></div>
          <ol class="steps">
            <li><span class="n">1</span><div>{{ 'Votre code est copié automatiquement :' | translate }}
              <div class="copy-row"><strong class="mono">{{ s.reference }}</strong>
                <button type="button" class="copy" (click)="copy(s.reference, 'reference')">{{ (copied() === 'reference' ? 'Copié' : 'Copier') | translate }}</button></div></div></li>
            <li><span class="n">2</span><div>{{ 'Ouvrez le lien Revolut, saisissez le montant et collez votre code dans la note, puis validez.' | translate }}</div></li>
            <li><span class="n">3</span><div>{{ (s.offer.whatsappNumber ? 'Faites une capture d’écran du reçu de paiement et envoyez-la-nous sur WhatsApp.' : 'Faites une capture d’écran du reçu de paiement et envoyez-la depuis Aide, Nouvelle demande.') | translate }}</div></li>
          </ol>
          <ion-button class="revolut" expand="block" [href]="s.offer.revolutMeUrl" target="_blank" rel="noopener" (click)="copy(s.reference, 'reference')">
            {{ 'Payer avec Revolut' | translate }}
          </ion-button>
          @if (s.offer.whatsappNumber) {
            <ion-button class="proof" expand="block" color="success" [href]="proofLink()" target="_blank" rel="noopener">
              <img src="assets/payment/whatsapp.svg" alt="" width="22" height="22" slot="start">{{ 'Envoyer la preuve sur WhatsApp' | translate }}
            </ion-button>
          }
          <p class="note">{{ 'Votre abonnement est activé dès réception du paiement. Vous recevez une notification.' | translate }}</p>
        } @else if (method() === 'whatsapp') {
          <div class="brand" data-method="whatsapp"><img src="assets/payment/whatsapp.svg" alt="" width="44" height="44">
            <div><small>{{ 'Montant à payer' | translate }}</small><strong class="big">{{ price() || '—' }}</strong></div></div>
          <p>{{ 'Vous souhaitez payer par un autre moyen (virement bancaire, espèces, autre application…) ? Écrivez-nous sur WhatsApp : votre message est déjà préparé avec votre code de référence, et nous vous indiquons la marche à suivre.' | translate }}</p>
          <ion-button class="other-payment" expand="block" color="success" [href]="link()" target="_blank" rel="noopener">
            <img src="assets/payment/whatsapp.svg" alt="" width="22" height="22" slot="start">{{ 'Continuer sur WhatsApp' | translate }}
          </ion-button>
          <p class="note">{{ 'Votre abonnement est activé dès réception du paiement. Vous recevez une notification.' | translate }}</p>
        }
      </div>
      </div>
    }`,
  styles: [`
    :host { display: block; }
    .premium { display: grid; gap: 10px; padding: 18px; border-radius: var(--ak-r-lg); background: var(--ak-surface); border: 1px solid var(--ak-border);
      background-image: linear-gradient(135deg, rgba(178, 138, 60, .10), transparent 55%); }
    .premium.active { border-color: rgba(178, 138, 60, .45); }
    p { margin: 0; font-size: 14px; color: var(--ak-text-2); }
    h3 { margin: 0; font-size: 18px; font-weight: 800; color: var(--ak-text); }
    .eyebrow { font-size: 12px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--ak-gold, #b28a3c); }
    .head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
    .badge { padding: 4px 10px; border-radius: 999px; background: #1d2130; color: #e2c27e; font-size: 13px; font-weight: 800; }
    .until { font-weight: 700; color: var(--ak-text); font-size: 14px; }
    .meter { height: 8px; border-radius: 999px; background: var(--ak-surface-3, #eeede8); overflow: hidden; }
    .meter span { display: block; height: 100%; border-radius: inherit; background: var(--ak-gold, #b28a3c); }
    .meter.expiring span { background: var(--ak-danger); }
    .countdown { color: var(--ak-text); font-weight: 600; }
    .countdown.expiring { color: var(--ak-danger); font-weight: 800; }
    .price { font-size: 26px; font-weight: 900; color: var(--ak-text); line-height: 1.1; }
    .per { font-size: 13px; }
    .perks { margin: 2px 0; padding: 0; list-style: none; display: grid; gap: 6px; }
    .perks li { position: relative; padding-inline-start: 24px; font-size: 14px; color: var(--ak-text); }
    .perks li::before { content: '✓'; position: absolute; inset-inline-start: 0; top: -1px; width: 18px; height: 18px; border-radius: 50%;
      background: rgba(178, 138, 60, .18); color: var(--ak-gold-strong, #82621f); font-size: 12px; font-weight: 900; display: grid; place-items: center; }
    .cta { margin: 4px 0 0; --border-radius: 12px; font-weight: 800; }
    .reference { font-size: 12px; user-select: all; }
    .outside-note { margin: 0; font-size: 12.5px; color: var(--ak-text-2); text-align: center; }
    [role=alert] { color: var(--ak-danger); }

    .sheet-layer { display: contents; }
    .backdrop { position: fixed; inset: 0; z-index: 1000; background: rgba(10, 12, 20, .45); animation: fade .2s ease-out; }
    .sheet { position: fixed; z-index: 1001; inset-inline: 0; bottom: 0; margin: 0 auto; max-width: 560px; max-height: 92vh; overflow: auto;
      display: grid; gap: 14px; padding: 16px 18px calc(20px + env(safe-area-inset-bottom)); border-radius: 22px 22px 0 0;
      background: var(--ak-surface); color: var(--ak-text); box-shadow: 0 -12px 40px rgba(0, 0, 0, .25); animation: rise .25s ease-out; }
    .sheet header { display: flex; align-items: center; gap: 8px; }
    .sheet header h3 { flex: 1; font-size: 17px; }
    .icon-button { width: 36px; height: 36px; flex: none; border: 0; border-radius: 50%; background: var(--ak-surface-2); color: var(--ak-text); font-size: 18px; cursor: pointer; }
    .back { font-size: 26px; line-height: 1; }
    :host-context([dir=rtl]) .back, :host-context([dir=rtl]) .chevron { transform: scaleX(-1); }
    .summary { display: grid; gap: 6px; padding: 14px; border-radius: 14px; background: var(--ak-surface-2); }
    .summary > div { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 10px; }
    .big { font-size: 22px; font-weight: 900; color: var(--ak-text); }
    small { font-size: 12px; color: var(--ak-text-2); }
    .muted { font-size: 13px; }
    .cgv { display: flex; gap: 10px; align-items: flex-start; font-size: 13px; color: var(--ak-text); line-height: 1.45; }
    .cgv input { margin-top: 2px; width: 20px; height: 20px; flex: none; accent-color: var(--ak-primary); }
    .cgv a { display: inline-block; margin-top: 4px; font-weight: 700; color: var(--ak-primary); }
    .choose { font-size: 13px; font-weight: 800; color: var(--ak-text); text-transform: uppercase; letter-spacing: .06em; }
    .methods { display: grid; gap: 10px; }
    .method { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px; text-align: start; cursor: pointer;
      border: 1.5px solid var(--ak-border); border-radius: 14px; background: var(--ak-surface); color: var(--ak-text); font: inherit;
      transition: border-color .15s, box-shadow .15s, transform .1s; }
    .method:not(:disabled):hover, .method:not(:disabled):focus-visible { box-shadow: 0 4px 14px rgba(0, 0, 0, .08); }
    .method:not(:disabled):active { transform: scale(.99); }
    .method:disabled { opacity: .45; cursor: not-allowed; }
    .method[data-method=wave]:not(:disabled):hover { border-color: #1DC4FF; }
    .method[data-method=orange]:not(:disabled):hover { border-color: #FF7900; }
    .method[data-method=paypal]:not(:disabled):hover { border-color: #003087; }
    .method[data-method=whatsapp]:not(:disabled):hover { border-color: #25D366; }
    .method[data-method=wero]:not(:disabled):hover { border-color: #d6c400; }
    .method[data-method=revolut]:not(:disabled):hover { border-color: #191c1f; }
    .method img { border-radius: 10px; flex: none; }
    .label { flex: 1; display: grid; gap: 2px; }
    .label strong { font-size: 15px; }
    .chevron { font-size: 24px; color: var(--ak-text-2); }
    .hint { font-size: 12px; text-align: center; }
    .brand { display: flex; align-items: center; gap: 14px; padding: 14px; border-radius: 14px; }
    .brand > div { display: grid; gap: 2px; }
    .brand[data-method=wave] { background: rgba(29, 196, 255, .12); }
    .brand[data-method=orange] { background: rgba(255, 121, 0, .12); }
    .brand[data-method=paypal] { background: rgba(0, 48, 135, .10); }
    .brand[data-method=whatsapp] { background: rgba(37, 211, 102, .12); }
    .brand[data-method=wero] { background: rgba(255, 240, 72, .22); }
    .brand[data-method=revolut] { background: rgba(25, 28, 31, .08); }
    .brand img { border-radius: 12px; flex: none; }
    .steps { margin: 0; padding: 0; list-style: none; display: grid; gap: 14px; }
    .steps li { display: flex; gap: 12px; font-size: 14px; color: var(--ak-text); line-height: 1.45; }
    .steps li > div { flex: 1; display: grid; gap: 6px; }
    .n { width: 26px; height: 26px; flex: none; border-radius: 50%; background: #1d2130; color: #e2c27e; font-size: 13px; font-weight: 900; display: grid; place-items: center; }
    .copy-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 12px;
      background: var(--ak-surface-2); border: 1px dashed var(--ak-border-strong, #cfccc2); }
    .mono { font-size: 17px; font-weight: 900; letter-spacing: .04em; user-select: all; }
    .mono.email { font-size: 15px; letter-spacing: 0; overflow-wrap: anywhere; min-width: 0; }
    .copy { flex: none; padding: 7px 12px; border: 0; border-radius: 999px; background: #1d2130; color: #fff; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
    .proof, .other-payment { --border-radius: 12px; font-weight: 800; }
    .other-payment img { margin-inline-end: 8px; border-radius: 6px; }
    .proof img { margin-inline-end: 8px; border-radius: 6px; }
    .revolut { --background: #191c1f; --background-hover: #000; --color: #fff; --border-radius: 12px; font-weight: 800; }
    .paypal { --background: #FFC439; --background-hover: #f2b52a; --color: #003087; --border-radius: 12px; font-weight: 800; }
    .note { font-size: 12px; text-align: center; }
    @keyframes rise { from { transform: translateY(40px); opacity: 0; } to { transform: none; opacity: 1; } }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
    @media (prefers-reduced-motion: reduce) { .sheet, .backdrop { animation: none; } }
  `]
})
export class SubscriptionCardComponent implements OnInit, OnDestroy {
  private readonly api = inject(SubscriptionApi);
  private readonly auth = inject(AuthService);
  private readonly language = inject(LanguageService);
  readonly status = signal<SubscriptionStatus | null>(null);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly sheetOpen = signal(false);
  readonly method = signal<PaymentMethod | null>(null);
  readonly copied = signal<'number' | 'reference' | null>(null);
  readonly cgvAccepted = signal(false);
  readonly cgvUrl = legalUrl('cgv');
  /** Abonnement payé en cours : « Renouveler ». Un Premium offert (période gratuite) garde « S'abonner ». */
  readonly paid = computed(() => !!this.status()?.premium && !this.status()?.freePeriod);

  /** Moyens proposés, dans l'ordre d'affichage, selon ce que l'administrateur a configuré. */
  readonly methods = computed<MethodTile[]>(() => {
    const offer = this.status()?.offer;
    return !offer?.enabled ? [] : paymentMethodTiles(offer);
  });
  /** Tarif affiché : un montant saisi en chiffres seuls dans l'admin (« 30000 ») devient « 30 000 FCFA ». */
  readonly price = computed(() => priceWithCurrency(this.status()?.offer.priceLabel ?? '', value => this.language.number(value)));
  readonly tile = computed(() => this.methods().find(m => m.id === this.method()) ?? null);
  readonly tileTitle = computed(() => this.method() === 'whatsapp' ? 'Autre moyen de paiement' : 'Payer avec {0}');

  /** Jours entiers restants avant la fin de l'abonnement (0 le dernier jour), null sans date de fin. */
  readonly daysLeft = computed(() => {
    const end = this.status()?.endsAt;
    return end ? Math.max(0, Math.ceil((new Date(end).getTime() - Date.now()) / 86_400_000)) : null;
  });
  /** Part restante de la période, rapportée à la durée de l'offre (barre de progression). */
  readonly progress = computed(() => {
    const days = this.daysLeft(), months = this.status()?.offer.durationMonths || 12;
    return days === null ? 0 : Math.min(100, Math.max(3, Math.round(100 * days / (months * 30.44))));
  });
  readonly endDate = computed(() => {
    const end = this.status()?.endsAt;
    return end ? this.language.longDate(end) : '';
  });
  readonly link = computed(() => {
    const s = this.status(); if (!s) return '';
    const email = this.auth.email() || this.api.handoff()?.email;
    const message = this.language.t(this.paid()
      ? 'Bonjour, je souhaite renouveler mon abonnement Premium Adad Kamila ({0} mois) avec un autre moyen de paiement que ceux proposés dans l’application. Pourriez-vous m’indiquer la marche à suivre ? Mon code de référence : {1}{2}. Merci.'
      : 'Bonjour, je souhaite souscrire à l’abonnement Premium Adad Kamila ({0} mois) avec un autre moyen de paiement que ceux proposés dans l’application. Pourriez-vous m’indiquer la marche à suivre ? Mon code de référence : {1}{2}. Merci.',
      [this.language.number(s.offer.durationMonths), s.reference, email ? ` (${email})` : '']);
    return whatsappLink(s.offer.whatsappNumber, message);
  });
  /** Message WhatsApp pré-rempli pour envoyer la preuve d'un transfert Wave / Orange Money. */
  readonly proofLink = computed(() => {
    const s = this.status(), tile = this.tile(); if (!s || !tile) return '';
    const email = this.auth.email() || this.api.handoff()?.email;
    const message = this.language.t('Bonjour, je viens de payer mon abonnement Premium Adad Kamila avec {0}. Mon code : {1}{2}. Voici la capture du transfert.',
      [tile.name, s.reference, email ? ` (${email})` : '']);
    return whatsappLink(s.offer.whatsappNumber, message);
  });
  // Au retour de WhatsApp ou du paiement, l'abonnement peut avoir été activé entre-temps.
  private readonly onVisible = () => { if (document.visibilityState === 'visible' && !this.status()?.premium) void this.load(true); };

  /**
   * Panneau de paiement rattaché directement à <body> : la page Paramètres (et les écrans animés) appliquent un
   * transform qui fait de leur conteneur la référence des éléments « position: fixed ». Le panneau s'ouvrait alors
   * en bas de la page, hors de l'écran, et la case des CGV restait inaccessible (retour du 22/11/2026).
   */
  private readonly sheetLayer = viewChild<ElementRef<HTMLElement>>('sheetLayer');
  private readonly portal = effect(() => {
    const layer = this.sheetLayer()?.nativeElement;
    if (layer && layer.parentElement !== document.body) document.body.appendChild(layer);
  });

  ngOnInit() { void this.load(); document.addEventListener('visibilitychange', this.onVisible); }
  ngOnDestroy() { document.removeEventListener('visibilitychange', this.onVisible); this.sheetLayer()?.nativeElement.remove(); }

  @HostListener('document:keydown.escape') onEscape() { if (this.sheetOpen()) this.close(); }

  /** iPhone : l'abonnement se prend sur le site, dans le navigateur. */
  readonly outside = inject(SUBSCRIBE_OUTSIDE_APP);
  private readonly page = inject(SubscriptionPage);

  open(): void {
    if (this.outside) { void this.page.open(); return; }
    this.method.set(null); this.copied.set(null); this.sheetOpen.set(true); }
  close(): void { this.sheetOpen.set(false); this.method.set(null); }

  /** Choix d'un moyen : seulement après l'acceptation des CGV ; prévient le propriétaire (cloche du back-office). */
  choose(method: PaymentMethod): void {
    if (!this.cgvAccepted()) return;
    this.method.set(method); this.copied.set(null);
    const channel: RequestChannel = method === 'paypal' ? 'PAYPAL_ME' : method === 'whatsapp' ? 'WHATSAPP'
      : method === 'revolut' ? 'REVOLUT' : method === 'wero' ? 'WERO' : 'MOBILE_MONEY';
    this.notifyRequest(channel);
  }

  /** Numéro au format international lisible : +221 76 246 06 82 pour le Sénégal, +chiffres sinon. */
  phone(digits: string): string {
    const senegal = /^221(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(digits);
    return senegal ? `+221 ${senegal.slice(1).join(' ')}` : `+${digits}`;
  }

  copy(value: string, what: 'number' | 'reference'): void {
    void navigator.clipboard?.writeText(value).then(() => this.copied.set(what), () => this.copied.set(null));
  }

  /** Prévient le propriétaire dans le back-office ; sans effet visible ni blocage si l'envoi échoue. */
  notifyRequest(channel: RequestChannel): void {
    this.api.request(channel).subscribe({error: () => undefined});
  }

  async load(silent = false) {
    if (this.loading()) return;
    if (!silent) this.loading.set(true);
    try {
      this.status.set(await firstValueFrom(this.api.status())); this.failed.set(false);
      if (!this.paid() && this.methods().length && takePremiumIntent()) this.open();
    }
    catch { if (!silent) this.failed.set(true); }
    finally { this.loading.set(false); }
  }
}
