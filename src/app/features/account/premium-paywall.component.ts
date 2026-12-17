import {ChangeDetectionStrategy, Component, ElementRef, HostListener, OnDestroy, OnInit, computed, effect, inject, input, output, signal, viewChild} from '@angular/core';
import {IonButton} from '@ionic/angular';
import {firstValueFrom, timeout} from 'rxjs';
import {AuthService} from '../../core/services/auth.service';
import {LanguageService} from '../../core/services/language.service';
import {SubscriptionApi, SubscriptionOffer} from '../../core/services/subscription.api';
import {TranslatePipe} from '../../core/i18n/translation-pipes';
import {paymentMethodTiles, priceWithCurrency, rememberPremiumIntent} from './subscription-card.component';
import {SubscriptionPage, SUBSCRIBE_OUTSIDE_APP} from '../../core/subscription-page';

/**
 * Fenêtre « Débloquez Premium » affichée quand les essais gratuits sont épuisés (retour client du 25/11/2026) :
 * avantages et prix, puis, sur « S'abonner », les moyens de paiement.
 * - Compte connecté : `subscribe` est émis et la page ouvre le panneau de paiement de la carte Premium.
 * - Visiteur : les moyens de paiement sont présentés ; un compte est nécessaire pour payer (le code de référence
 *   sert à activer l'abonnement). Le choix est mémorisé : après la connexion, le panneau de paiement s'ouvre.
 * - iPhone : « S'abonner » ouvre la page d'abonnement du site dans le navigateur (paiement hors de l'application).
 * Rien n'est affiché si l'offre est désactivée.
 */
@Component({
  selector: 'app-premium-paywall', standalone: true, imports: [IonButton, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (offer(); as o) {
      <div class="layer" #layer>
        <div class="backdrop" (click)="closed.emit()"></div>
        <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="paywall-title">
          <header>
            @if (step() === 'methods') { <button type="button" class="icon-button back" (click)="step.set('offer')" [attr.aria-label]="'Retour' | translate">‹</button> }
            <p class="eyebrow">{{ 'Abonnement Premium' | translate }}</p>
            <button type="button" class="icon-button" (click)="closed.emit()" [attr.aria-label]="'Fermer' | translate">✕</button>
          </header>
          @if (step() === 'offer') {
            <h3 id="paywall-title">{{ (limit() ? 'Vos {0} essais gratuits sont utilisés' : 'Vos essais gratuits sont utilisés') | translate:[language.number(limit() ?? 0)] }}</h3>
            <p>{{ 'Passez à Premium pour continuer vos recherches sans limite.' | translate }}</p>
            <div class="summary">
              @if (price()) { <strong class="price">{{ price() }}</strong> }
              <small>{{ '{0} mois · paiement unique' | translate:[o.durationMonths] }}</small>
            </div>
            <ul class="perks">
              <li>{{ 'Recherche inverse illimitée' | translate }}</li>
              <li>{{ 'Recherche multi-nombres' | translate }}</li>
              <li>{{ 'Sans publicité' | translate }}</li>
              <li>{{ 'Sans renouvellement automatique' | translate }}</li>
            </ul>
            <ion-button class="cta" expand="block" (click)="subscribeClicked()">{{ (outside ? 'S’abonner sur le site' : 'S’abonner') | translate }}</ion-button>
            @if (outside) { <p class="note">{{ 'La page d’abonnement s’ouvre dans votre navigateur. Connectez-vous avec le même compte.' | translate }}</p> }
            <button type="button" class="later" (click)="closed.emit()">{{ 'Plus tard' | translate }}</button>
          } @else {
            <h3 id="paywall-title">{{ 'Moyens de paiement' | translate }}</h3>
            <div class="summary">
              @if (price()) { <strong class="price">{{ price() }}</strong> }
              <small>{{ '{0} mois · paiement unique' | translate:[o.durationMonths] }}</small>
            </div>
            <ul class="methods">
              @for (m of methods(); track m.id) {
                <li><img [src]="m.icon" alt="" width="36" height="36"><span><strong>{{ m.name | translate }}</strong><small>{{ m.hint | translate }}</small></span></li>
              }
            </ul>
            <p class="note">{{ 'Pour payer, créez votre compte gratuit ou connectez-vous : votre code de référence permet d’activer votre abonnement. Le paiement s’ouvre ensuite automatiquement.' | translate }}</p>
            <ion-button class="cta" expand="block" [disabled]="!auth.available() || auth.busy()" (click)="continueWith('register')">{{ 'Créer un compte' | translate }}</ion-button>
            <ion-button expand="block" fill="outline" [disabled]="!auth.available() || auth.busy()" (click)="continueWith('login')">{{ 'Se connecter' | translate }}</ion-button>
            @if (!auth.available()) { <p class="note">{{ 'La connexion est actuellement indisponible. Veuillez réessayer plus tard.' | translate }}</p> }
          }
        </div>
      </div>
    }`,
  styles: [`
    :host { display: contents; }
    .backdrop { position: fixed; inset: 0; z-index: 1000; background: rgba(10, 12, 20, .45); animation: fade .2s ease-out; }
    .sheet { position: fixed; z-index: 1001; inset-inline: 0; bottom: 0; margin: 0 auto; max-width: 560px; max-height: 92vh; overflow: auto;
      display: grid; gap: 12px; padding: 16px 18px calc(20px + env(safe-area-inset-bottom)); border-radius: 22px 22px 0 0;
      background: var(--ak-surface); color: var(--ak-text); box-shadow: 0 -12px 40px rgba(0, 0, 0, .25); animation: rise .25s ease-out;
      background-image: linear-gradient(160deg, rgba(178, 138, 60, .12), transparent 45%); }
    header { display: flex; align-items: center; gap: 8px; }
    .eyebrow { flex: 1; margin: 0; font-size: 12px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--ak-gold, #b28a3c); }
    .icon-button { width: 36px; height: 36px; flex: none; border: 0; border-radius: 50%; background: var(--ak-surface-2); color: var(--ak-text); font-size: 18px; cursor: pointer; }
    .back { font-size: 26px; line-height: 1; }
    :host-context([dir=rtl]) .back { transform: scaleX(-1); }
    h3 { margin: 0; font-size: 20px; font-weight: 800; }
    p { margin: 0; font-size: 14px; color: var(--ak-text-2); }
    .summary { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 10px; padding: 14px; border-radius: 14px; background: var(--ak-surface-2); }
    .price { font-size: 26px; font-weight: 900; line-height: 1.1; }
    small { font-size: 12.5px; color: var(--ak-text-2); }
    .perks { margin: 0; padding: 0; list-style: none; display: grid; gap: 8px; }
    .perks li { position: relative; padding-inline-start: 26px; font-size: 14.5px; }
    .perks li::before { content: '✓'; position: absolute; inset-inline-start: 0; top: 0; width: 18px; height: 18px; border-radius: 50%;
      background: rgba(178, 138, 60, .18); color: var(--ak-gold-strong, #82621f); font-size: 12px; font-weight: 900; display: grid; place-items: center; }
    .methods { margin: 0; padding: 0; list-style: none; display: grid; gap: 8px; }
    .methods li { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid var(--ak-border); border-radius: 14px; background: var(--ak-surface); }
    .methods img { border-radius: 9px; flex: none; }
    .methods span { display: grid; gap: 2px; }
    .methods strong { font-size: 14.5px; }
    .note { font-size: 13px; line-height: 1.5; }
    .cta { margin: 4px 0 0; --border-radius: 12px; font-weight: 800; }
    .later { justify-self: center; padding: 8px 12px; border: 0; background: none; color: var(--ak-text-2); font: inherit; font-size: 13.5px; font-weight: 700; cursor: pointer; }
    @keyframes rise { from { transform: translateY(40px); opacity: 0; } to { transform: none; opacity: 1; } }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
    @media (prefers-reduced-motion: reduce) { .sheet, .backdrop { animation: none; } }
  `]
})
export class PremiumPaywallComponent implements OnInit, OnDestroy {
  private readonly api = inject(SubscriptionApi);
  readonly auth = inject(AuthService);
  readonly language = inject(LanguageService);
  /** Nombre d'essais gratuits, pour le titre. */
  readonly limit = input<number | null>(null);
  /** Compte connecté : « S'abonner » ouvre directement le paiement de la carte Premium. */
  readonly subscribe = output<void>();
  readonly closed = output<void>();
  readonly offer = signal<SubscriptionOffer | null>(null);
  readonly step = signal<'offer' | 'methods'>('offer');
  readonly outside = inject(SUBSCRIBE_OUTSIDE_APP);
  private readonly page = inject(SubscriptionPage);
  readonly price = computed(() => priceWithCurrency(this.offer()?.priceLabel ?? '', value => this.language.number(value)));
  readonly methods = computed(() => { const o = this.offer(); return o ? paymentMethodTiles(o) : []; });

  /** Rattachée à <body> : un conteneur animé (transform) décalerait les éléments « position: fixed ». */
  private readonly layer = viewChild<ElementRef<HTMLElement>>('layer');
  private readonly portal = effect(() => {
    const layer = this.layer()?.nativeElement;
    if (layer && layer.parentElement !== document.body) document.body.appendChild(layer);
  });

  async ngOnInit(): Promise<void> {
    try {
      const offer = await firstValueFrom(this.api.offer().pipe(timeout(10000)));
      if (offer?.enabled && paymentMethodTiles(offer).length) this.offer.set(offer);
      else this.closed.emit();
    } catch { this.closed.emit(); }
  }

  ngOnDestroy(): void { this.layer()?.nativeElement.remove(); }

  @HostListener('document:keydown.escape') onEscape() { if (this.offer()) this.closed.emit(); }

  subscribeClicked(): void {
    if (this.outside) { void this.page.open(); this.closed.emit(); return; }
    if (this.auth.authenticated()) this.subscribe.emit();
    else this.step.set('methods');
  }

  continueWith(action: 'register' | 'login'): void {
    rememberPremiumIntent();
    if (action === 'register') this.auth.register(); else this.auth.login();
  }
}
