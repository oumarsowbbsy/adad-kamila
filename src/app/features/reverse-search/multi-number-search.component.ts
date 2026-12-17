import {ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {HttpErrorResponse} from '@angular/common/http';
import {IonButton, IonSpinner} from '@ionic/angular';
import {firstValueFrom} from 'rxjs';
import {LanguageService} from '../../core/services/language.service';
import {TranslatePipe} from '../../core/i18n/translation-pipes';
import {ClassifiedSearchResponse, MultiSearchResponse, ReverseSearchAccess, ReverseSearchApi} from './reverse-search.api';
import {PremiumOfferPreviewComponent} from '../account/premium-offer-preview.component';

export const MAX_NUMBERS = 5;

/** Un seul entier positif, chiffres arabes ou persans compris ; null si la saisie n'en contient pas exactement un. */
export function parseSingleNumber(input: string): number | null {
  const values = parseNumbers(input);
  return values?.length === 1 ? values[0] : null;
}

/** Extrait les nombres entiers positifs d'une saisie libre (« 644, 786 92 »), sans doublon, dans l'ordre. */
export function parseNumbers(input: string): number[] | null {
  // Chiffres arabes-indiens (٠-٩, ۰-۹) et virgule / point-virgule arabes acceptés.
  const latin = input.replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x06F0));
  const parts = latin.split(/[\s,;/+\u060C\u061B]+/).filter(Boolean);
  const values: number[] = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const value = Number(part);
    if (!Number.isSafeInteger(value) || value <= 0) return null;
    if (!values.includes(value)) values.push(value);
  }
  return values;
}

/** Recherche multi-nombres (Premium, CDC §83) : plusieurs nombres d'un coup, les résultats de chacun. */
@Component({
  selector: 'app-multi-number-search', standalone: true, imports: [FormsModule, IonButton, IonSpinner, TranslatePipe, PremiumOfferPreviewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="multi" [attr.aria-label]="'Recherche multi-nombres' | translate">
      <h2>{{ 'Recherche multi-nombres' | translate }} <span class="premium">Premium</span></h2>
      <p class="intro">{{ 'Cherchez jusqu’à 5 nombres à la fois.' | translate }}</p>
      @if (!allowed()) {
        <p class="locked">{{ lockedMessage() | translate }}</p>
        @if (access() === 'GUEST') { <app-premium-offer-preview></app-premium-offer-preview> }
      } @else {
        <form (ngSubmit)="search()">
          <label for="multi-values">{{ 'Nombres (séparés par des virgules ou des espaces)' | translate }}</label>
          <input id="multi-values" name="values" inputmode="text" enterkeyhint="search" autocomplete="off" autocapitalize="off" [(ngModel)]="text" placeholder="644, 786, 92" />
          <label for="multi-system">{{ 'Système' | translate }}</label>
          <select id="multi-system" name="system" [(ngModel)]="system">
            <option value="maghrebin">{{ 'Maghrébin' | translate }}</option>
            <option value="oriental">{{ 'Oriental' | translate }}</option>
          </select>
          <ion-button type="submit" [disabled]="loading()">{{ 'Rechercher ces nombres' | translate }}</ion-button>
        </form>
      }
      @if (loading()) { <ion-spinner name="dots"></ion-spinner> }
      @if (error()) { <p class="error" role="alert">{{ error() | translate }}</p> }

      @if (result(); as r) {
        <h3>{{ 'Résultats par nombre' | translate }}</h3>
        @for (n of r.numbers; track n.value) {
          <article class="number">
            <header>
              <strong>{{ i18n.number(n.value) }}</strong>
              <span>{{ '{0} Istikhradj' | translate:[total(n)] }}@if (n.truncated) { · {{ 'liste partielle' | translate }} }</span>
            </header>
            @for (line of preview(n); track $index) { <p class="line" dir="auto">{{ line }}</p> }
            <ion-button fill="outline" size="small" (click)="open.emit({value: n.value, system: r.system})">{{ 'Voir le détail' | translate }}</ion-button>
          </article>
        }
      }
    </section>`,
  styles: [`
    .multi { display: grid; gap: 8px; margin: 0 0 24px; padding: 16px; border-radius: var(--ak-r-lg); background: var(--ak-surface-2); border: 1px solid var(--ak-border); }
    h2 { margin: 0; font-size: 17px; font-weight: 800; display: flex; align-items: center; gap: 8px; }
    h3 { margin: 12px 0 0; font-size: 15px; font-weight: 800; }
    .premium { padding: 2px 8px; border-radius: 999px; background: var(--ak-gold); color: var(--ak-surface); font-size: 11px; }
    p { margin: 0; font-size: 14px; color: var(--ak-text-2); }
    label { font-size: 13px; font-weight: 600; margin-top: 6px; display: block; }
    input, select { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: var(--ak-r); border: 1px solid var(--ak-border); background: var(--ak-surface); color: var(--ak-text); font: inherit; }
    form { display: grid; gap: 4px; }
    .number { display: grid; gap: 6px; padding: 12px; border-radius: var(--ak-r); background: var(--ak-surface); border: 1px solid var(--ak-border); }
    .number header { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap; }
    .number strong { font-size: 20px; font-weight: 800; color: var(--ak-text); }
    .number header span { font-size: 12px; color: var(--ak-text-2); }
    .line { font-size: 15px; color: var(--ak-text); overflow-wrap: anywhere; }
    .error { color: var(--ak-danger); }
    .locked { font-style: italic; }
  `]
})
export class MultiNumberSearchComponent implements OnInit {
  private readonly api = inject(ReverseSearchApi);
  readonly i18n = inject(LanguageService);
  readonly access = input<ReverseSearchAccess>('GUEST');
  readonly defaultSystem = input<'maghrebin' | 'oriental'>('maghrebin');
  /** Ouvre la recherche détaillée d'un nombre dans l'écran principal. */
  readonly open = output<{value: number; system: 'maghrebin' | 'oriental'}>();
  readonly lockedMessage = computed(() => this.access() === 'GUEST'
    ? 'Réservée aux abonnés Premium. Connectez-vous pour vous abonner.'
    : 'Réservée aux abonnés Premium. Abonnez-vous depuis Mon compte.');
  readonly allowed = computed(() => ['PREMIUM', 'ADMIN', 'OPEN'].includes(this.access()));
  readonly result = signal<MultiSearchResponse | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  text = '';
  system: 'maghrebin' | 'oriental' = 'maghrebin';

  ngOnInit() { this.system = this.defaultSystem(); }

  total(n: ClassifiedSearchResponse) { return n.published.length + n.results.length; }
  preview(n: ClassifiedSearchResponse): string[] {
    return [...n.published.map(p => p.payload.original), ...n.results.map(r => r.expression)].slice(0, 3);
  }

  async search() {
    if (this.loading()) return;
    const values = parseNumbers(this.text);
    if (!values || values.length < 2 || values.length > MAX_NUMBERS) {
      this.error.set('Saisissez entre 2 et 5 nombres entiers positifs différents.');
      return;
    }
    this.loading.set(true); this.error.set(''); this.result.set(null);
    try {
      this.result.set(await firstValueFrom(this.api.multi(values, this.system)));
    } catch (e) {
      this.error.set(e instanceof HttpErrorResponse && e.status === 403
        ? 'Réservée aux abonnés Premium. Abonnez-vous depuis Mon compte.'
        : 'La recherche est indisponible. Veuillez réessayer.');
    } finally { this.loading.set(false); }
  }
}
