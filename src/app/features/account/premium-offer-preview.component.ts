import {ChangeDetectionStrategy, Component, OnInit, computed, inject, signal} from '@angular/core';
import {firstValueFrom, timeout} from 'rxjs';
import {LanguageService} from '../../core/services/language.service';
import {SubscriptionApi, SubscriptionOffer} from '../../core/services/subscription.api';
import {TranslatePipe} from '../../core/i18n/translation-pipes';
import {priceWithCurrency} from './subscription-card.component';

/**
 * Aperçu de l'offre Premium pour un visiteur non inscrit (retour client du 25/11/2026) : prix, durée et avantages
 * lus sur l'offre publique, avant même la création du compte. Rien n'est affiché si l'offre est désactivée,
 * introuvable, ou dans la version Play Store (aucun tarif hors Google Play).
 */
@Component({
  selector: 'app-premium-offer-preview', standalone: true, imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (offer(); as o) {
      <section class="premium" [attr.aria-label]="'Abonnement Premium' | translate">
        <p class="eyebrow">{{ 'Abonnement Premium' | translate }}</p>
        @if (price()) { <p class="price">{{ price() }}</p> }
        <p class="per">{{ '{0} mois · paiement unique' | translate:[o.durationMonths] }}</p>
        <ul class="perks">
          <li>{{ 'Recherche inverse illimitée' | translate }}</li>
          <li>{{ 'Recherche multi-nombres' | translate }}</li>
          <li>{{ 'Sans publicité' | translate }}</li>
          <li>{{ 'Sans renouvellement automatique' | translate }}</li>
        </ul>
        <p class="hint">{{ 'Créez un compte ou connectez-vous pour vous abonner.' | translate }}</p>
      </section>
    }`,
  styles: [`
    :host { display: block; }
    .premium { display: grid; gap: 8px; margin: 12px 0; padding: 18px; border-radius: var(--ak-r-lg); background: var(--ak-surface); border: 1px solid var(--ak-border);
      background-image: linear-gradient(135deg, rgba(178, 138, 60, .10), transparent 55%); }
    p { margin: 0; font-size: 14px; color: var(--ak-text-2); }
    .eyebrow { font-size: 12px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--ak-gold, #b28a3c); }
    .price { font-size: 26px; font-weight: 900; color: var(--ak-text); line-height: 1.1; }
    .per { font-size: 13px; }
    .perks { margin: 2px 0; padding: 0; list-style: none; display: grid; gap: 6px; }
    .perks li { position: relative; padding-inline-start: 24px; font-size: 14px; color: var(--ak-text); }
    .perks li::before { content: '✓'; position: absolute; inset-inline-start: 0; top: -1px; width: 18px; height: 18px; border-radius: 50%;
      background: rgba(178, 138, 60, .18); color: var(--ak-gold-strong, #82621f); font-size: 12px; font-weight: 900; display: grid; place-items: center; }
    .hint { font-size: 13px; }
  `]
})
export class PremiumOfferPreviewComponent implements OnInit {
  private readonly api = inject(SubscriptionApi);
  private readonly language = inject(LanguageService);
  readonly offer = signal<SubscriptionOffer | null>(null);
  readonly price = computed(() => priceWithCurrency(this.offer()?.priceLabel ?? '', value => this.language.number(value)));

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    try {
      const offer = await firstValueFrom(this.api.offer().pipe(timeout(10000)));
      this.offer.set(offer?.enabled ? offer : null);
    } catch { this.offer.set(null); }
  }
}
