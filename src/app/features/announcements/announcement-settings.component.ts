import {ChangeDetectionStrategy, Component, inject} from '@angular/core';
import {IonButton} from '@ionic/angular';
import {AnnouncementsStore} from '../../core/services/announcements.store';
import {TranslatePipe} from '../../core/i18n/translation-pipes';

/** Paramètres → Annonces : notification push des annonces (avec ou sans compte) et relecture des annonces en cours. */
@Component({
  selector: 'app-announcement-settings', standalone: true, imports: [IonButton, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section [attr.aria-label]="'Annonces' | translate">
      <h2>{{ 'Annonces' | translate }}</h2>
      <p class="hint">{{ 'Informations de l’équipe Adad Kamila : nouveautés, maintenance, événements.' | translate }}</p>
      @if (store.pushEnabled()) {
        <p>{{ 'Vous recevez les annonces en notification sur cet appareil.' | translate }}</p>
        <ion-button fill="outline" size="small" [disabled]="store.pushBusy()" (click)="store.disablePush()">{{ 'Ne plus recevoir les annonces en notification' | translate }}</ion-button>
      } @else {
        <ion-button size="small" [disabled]="store.pushBusy()" (click)="store.enablePush()">{{ 'Recevoir les annonces en notification' | translate }}</ion-button>
      }
      @if (store.pushMessage()) { <p role="status">{{ store.pushMessage() | translate }}</p> }
      @for (a of store.items(); track a.id) {
        @let text = store.text(a);
        <article [class.important]="a.level === 'IMPORTANT'">
          <strong dir="auto">{{ text.title }}</strong>
          <p dir="auto">{{ text.body }}</p>
        </article>
      } @empty { <p class="hint">{{ 'Aucune annonce en cours.' | translate }}</p> }
    </section>`,
  styles: [`
    section { margin: 12px 0; padding: 16px; border-radius: var(--ak-r-lg); background: var(--ak-surface-2); border: 1px solid var(--ak-border); }
    h2 { margin: 0 0 2px; font-size: 18px; font-weight: 800; }
    .hint { margin: 0 0 10px; color: var(--ak-muted); font-size: 13px; }
    p { font-size: 14px; color: var(--ak-text-2); }
    article { margin: 10px 0 0; padding: 10px 12px; border-radius: var(--ak-r); background: var(--ak-surface); border: 1px solid var(--ak-border); }
    article.important { border-color: color-mix(in srgb, var(--ak-gold) 50%, var(--ak-border)); background: var(--ak-gold-soft); }
    article p { margin: 4px 0 0; white-space: pre-line; overflow-wrap: anywhere; }
  `]
})
export class AnnouncementSettingsComponent {
  readonly store = inject(AnnouncementsStore);
}
