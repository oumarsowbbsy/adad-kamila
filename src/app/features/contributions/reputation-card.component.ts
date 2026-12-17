import {ChangeDetectionStrategy, Component, effect, inject, signal, untracked} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {IonButton, IonSpinner} from '@ionic/angular';
import {firstValueFrom} from 'rxjs';
import {AuthService} from '../../core/services/auth.service';
import {LanguageService} from '../../core/services/language.service';
import {TranslatePipe} from '../../core/i18n/translation-pipes';

export type ReputationLevel = 'NEW' | 'CONTRIBUTOR' | 'CONFIRMED' | 'EXPERT';
export type ReputationBadge = 'FIRST_APPROVED' | 'PUBLISHED' | 'FLAWLESS' | 'QURAN_SPECIALIST' | 'NAMES_SPECIALIST' | 'VERIFIED';
export interface Reputation {
  points: number; level: ReputationLevel; verified: boolean; reliability: number | null;
  approved: number; published: number; rejected: number; pending: number; badges: ReputationBadge[];
  next: {level: ReputationLevel; approvedNeeded: number; reliabilityNeeded: number | null} | null;
}

export const reputationLevels: Record<ReputationLevel, string> = {
  NEW: 'Nouveau contributeur', CONTRIBUTOR: 'Contributeur', CONFIRMED: 'Contributeur confirmé', EXPERT: 'Expert contributeur'
};
export const reputationBadges: Record<ReputationBadge, string> = {
  FIRST_APPROVED: 'Première contribution validée', PUBLISHED: 'Publiée dans l’application', FLAWLESS: 'Sans faute',
  QURAN_SPECIALIST: 'Spécialiste du Coran', NAMES_SPECIALIST: 'Spécialiste des noms', VERIFIED: 'Contributeur vérifié'
};

/** Réputation du contributeur connecté (CDC §40) : niveau, points, fiabilité, badges et prochain palier. */
@Component({
  selector: 'app-reputation-card', standalone: true, imports: [IonButton, IonSpinner, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="reputation" [attr.aria-label]="'Ma réputation de contributeur' | translate">
      <h2>{{ 'Ma réputation de contributeur' | translate }}</h2>
      @if (loading()) { <ion-spinner name="dots"></ion-spinner> }
      @else if (failed()) {
        <p role="alert" class="error">{{ 'Impossible de charger votre réputation.' | translate }}</p>
        <ion-button fill="outline" size="small" (click)="load()">{{ 'Actualiser' | translate }}</ion-button>
      } @else if (reputation(); as r) {
        <p class="level">
          <strong>{{ levels[r.level] | translate }}</strong>
          @if (r.verified) { <span class="verified">✓ {{ 'Contributeur vérifié' | translate }}</span> }
        </p>
        <div class="stats">
          <div><strong>{{ i18n.number(r.points) }}</strong><span>{{ 'Points' | translate }}</span></div>
          <div><strong>{{ r.reliability === null ? '—' : i18n.number(r.reliability) + ' %' }}</strong><span>{{ 'Fiabilité' | translate }}</span></div>
        </div>
        <p class="counts">{{ '{0} validée(s) · {1} publiée(s) · {2} rejetée(s) · {3} en attente' | translate:[r.approved, r.published, r.rejected, r.pending] }}</p>
        @if (r.badges.length) {
          <ul class="badges">
            @for (b of r.badges; track b) { <li [class.gold]="b === 'VERIFIED'">{{ badges[b] | translate }}</li> }
          </ul>
        }
        @if (r.next; as n) {
          <p class="next">
            {{ 'Prochain niveau : {0}' | translate:[(levels[n.level] | translate)] }} —
            @if (n.approvedNeeded > 0) { {{ 'encore {0} contribution(s) validée(s)' | translate:[n.approvedNeeded] }} }
            @if (n.reliabilityNeeded !== null) { {{ 'et une fiabilité d’au moins {0} %' | translate:[n.reliabilityNeeded] }} }
          </p>
        } @else {
          <p class="next">{{ 'Niveau maximal atteint.' | translate }}</p>
        }
        <p class="rule">{{ 'Les points viennent uniquement des contributions validées par un modérateur : une proposition en attente ne rapporte rien, un rejet en retire.' | translate }}</p>
      }
    </section>`,
  styles: [`
    .reputation { display: grid; gap: 8px; margin: 16px 0; padding: 16px; border-radius: var(--ak-r-lg); background: var(--ak-surface-2); border: 1px solid var(--ak-border); }
    h2 { margin: 0; font-size: 16px; font-weight: 800; }
    p { margin: 0; font-size: 14px; color: var(--ak-text-2); }
    .level { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .level strong { color: var(--ak-text); font-size: 17px; }
    .verified { padding: 2px 10px; border-radius: 999px; background: var(--ak-gold); color: var(--ak-surface); font-size: 12px; font-weight: 700; }
    .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .stats div { display: grid; gap: 2px; padding: 10px; border-radius: var(--ak-r); background: var(--ak-surface); text-align: center; }
    .stats strong { font-size: 20px; font-weight: 800; color: var(--ak-text); }
    .stats span, .counts, .rule { font-size: 12px; }
    .badges { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
    .badges li { padding: 4px 10px; border-radius: 999px; border: 1px solid var(--ak-border); background: var(--ak-surface); font-size: 12px; }
    .badges li.gold { border-color: var(--ak-gold); }
    .next { color: var(--ak-text); }
    .error { color: var(--ak-danger); }
  `]
})
export class ReputationCardComponent {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  readonly i18n = inject(LanguageService);
  readonly levels = reputationLevels;
  readonly badges = reputationBadges;
  readonly reputation = signal<Reputation | null>(null);
  readonly loading = signal(false);
  readonly failed = signal(false);
  private generation = 0;

  constructor() {
    // Rechargée à chaque changement de compte ; rien n'est conservé d'une session à l'autre.
    effect(() => {
      const owner = this.auth.authenticated() ? this.auth.userId() : null;
      untracked(() => { this.generation++; this.reputation.set(null); this.failed.set(false); if (owner) void this.load(); });
    });
  }

  async load() {
    const generation = ++this.generation;
    this.loading.set(true); this.failed.set(false);
    try {
      const value = await firstValueFrom(this.http.get<Reputation>('/api/v1/contributions/reputation'));
      if (generation === this.generation) this.reputation.set(value);
    } catch {
      if (generation === this.generation) this.failed.set(true);
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }
}
