import {Component, inject, input, output} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {IonButton} from '@ionic/angular';
import {NotificationsStore, UserNotification} from '../../core/services/notifications.store';
import {LanguageService} from '../../core/services/language.service';
import {TranslatePipe, TranslateErrorPipe, LocalizedDatePipe} from '../../core/i18n/translation-pipes';

@Component({selector: 'app-notifications', standalone: true, imports: [FormsModule, IonButton, TranslatePipe, TranslateErrorPipe, LocalizedDatePipe], templateUrl: './notifications.component.html', styles: [`section{margin:6px 0;padding:16px;border-radius:var(--ak-r-lg);background:var(--ak-surface-2);border:1px solid var(--ak-border)}section.compact{margin:0;padding:0;border:0;background:transparent}h2{margin:0 0 2px;font-size:18px;font-weight:800}.hint{margin:0 0 10px}.inbox-controls{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px}.inbox-controls ion-button{margin:0}.inbox-controls [aria-pressed=true]{--background:var(--ak-primary-soft)}.read-label{font-size:12px;color:var(--ak-muted)}label{display:flex;align-items:center;gap:10px;margin:12px 0;font-weight:500}article{position:relative;margin:10px 0;padding:12px 14px;border-radius:var(--ak-r);background:var(--ak-surface);border:1px solid var(--ak-border)}article p{margin:4px 0;font-size:14px;color:var(--ak-text-2)}article ion-button{margin:4px 4px 0 0}article.unread{border-color:color-mix(in srgb,var(--ak-gold) 45%,var(--ak-border));background:var(--ak-gold-soft)}article.unread strong::before{content:"";display:inline-block;width:8px;height:8px;margin-inline-end:8px;border-radius:50%;background:var(--ak-gold);vertical-align:middle}time{display:block;font-size:12px}`]})
export class NotificationsComponent {
  readonly showPreferences = input(true);
  /** false dans Mon compte : l'historique reste accessible depuis la cloche, seules les préférences y sont réglées. */
  readonly showInbox = input(true);
  readonly notificationOpened = output<void>();
  readonly store = inject(NotificationsStore); readonly i18n = inject(LanguageService);
  async open(event: UserNotification) { if (await this.store.open(event.id)) this.notificationOpened.emit(); }
  title(event: UserNotification) { return event.kind === 'SUBSCRIPTION' ? 'Votre abonnement Premium' : event.kind === 'CONTRIBUTION' ? 'Votre contribution' : event.kind === 'REPORT' ? 'Votre signalement' : 'Votre demande d’aide'; }
  status(value: string) { return ({PENDING: 'En attente', UNDER_REVIEW: 'En cours de vérification', APPROVED: 'Validée', REJECTED: 'Rejetée', NEEDS_CORRECTION: 'Correction demandée', ARCHIVED: 'Archivée', PUBLISHED: 'Publiée', ACTIVE: 'Abonnement activé', EXPIRING: 'Se termine bientôt', EXPIRED: 'Abonnement expiré', OPEN: 'Ouvert', IN_PROGRESS: 'En cours de traitement', RESOLVED: 'Résolu', CLOSED: 'Clôturé'} as Record<string, string>)[value] ?? value; }
}
