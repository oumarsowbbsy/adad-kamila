import {ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {HttpErrorResponse} from '@angular/common/http';
import {IonButton, IonSpinner} from '@ionic/angular';
import {firstValueFrom} from 'rxjs';
import {AuthService} from '../../core/services/auth.service';
import {LanguageService} from '../../core/services/language.service';
import {LocalizedValidationDirective} from '../../core/i18n/localized-validation.directive';
import {TranslatePipe, TranslateErrorPipe} from '../../core/i18n/translation-pipes';
import {SupportApi, SupportPrefill, SupportReason, supportReasons} from '../../core/services/support.api';

/**
 * Page dédiée au signalement d'une erreur sur un résultat (retour client du 22/11/2026) : elle remplace le
 * détour par le centre d'aide, qui faisait perdre les résultats affichés. « Retour » ramène à l'écran d'origine.
 */
@Component({
  selector: 'app-report-error',
  standalone: true,
  imports: [FormsModule, IonButton, IonSpinner, LocalizedValidationDirective, TranslatePipe, TranslateErrorPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let result = prefill().context;
    <section class="card concerned">
      <small>{{ "Résultat concerné :" | translate }}</small>
      <p class="value"><strong>{{ i18n.number(result.observedValue) }}</strong>@if (result.system) { <span>· {{ systemLabel(result.system) | translate }}</span> }</p>
      @if (result.text) { <p class="text" lang="ar" dir="rtl">{{ result.text }}</p> }
    </section>

    @if (!auth.authenticated()) {
      <p class="hint">{{ "Connectez-vous pour envoyer une demande et retrouver les réponses du support." | translate }}</p>
      <ion-button expand="block" [disabled]="!auth.available() || auth.busy()" (click)="auth.login()">{{ "Se connecter" | translate }}</ion-button>
      <ion-button expand="block" fill="outline" [disabled]="!auth.available() || auth.busy()" (click)="auth.register()">{{ "Créer un compte" | translate }}</ion-button>
      @if (auth.error()) { <p class="error" role="alert">{{ (auth.error()) | translateError }}</p> }
    } @else if (sent()) {
      <section class="card sent" role="status">
        <h2>{{ "Merci, votre signalement a été envoyé." | translate }}</h2>
        <p>{{ "La réponse du support apparaîtra dans Aide, Mes demandes. Vous recevrez une notification." | translate }}</p>
        <ion-button expand="block" (click)="done.emit()">{{ "Retour" | translate }}</ion-button>
        <ion-button expand="block" fill="clear" (click)="requests.emit()">{{ "Voir mes demandes" | translate }}</ion-button>
      </section>
    } @else {
      <form class="card" #reportForm="ngForm" (ngSubmit)="send()"><fieldset [disabled]="busy()">
        <label for="report-page-reason">{{ "Type d’erreur" | translate }}</label>
        <select appLocalizedValidation id="report-page-reason" name="reason" required [(ngModel)]="reason">
          <option value="" disabled>{{ "Choisir un motif" | translate }}</option>
          @for (option of reasonOptions; track option[0]) { <option [value]="option[0]">{{ (option[1]) | translate }}</option> }
        </select>
        <label for="report-page-subject">{{ "Titre" | translate }}</label>
        <input appLocalizedValidation id="report-page-subject" name="subject" maxlength="140" required [(ngModel)]="subject">
        <label for="report-page-message">{{ "Description" | translate }}</label>
        <textarea appLocalizedValidation id="report-page-message" name="message" rows="5" minlength="10" maxlength="4000" required [(ngModel)]="message"
                  [placeholder]="'Décrivez ce que vous avez constaté et le résultat attendu.' | translate"></textarea>
        @if (error()) { <p class="error" role="alert">{{ (error()) | translateError }}</p> }
        <ion-button type="submit" expand="block" [disabled]="busy() || reportForm.invalid">
          @if (busy()) { <ion-spinner name="crescent"></ion-spinner> } @else { {{ "Envoyer le signalement" | translate }} }
        </ion-button>
        <ion-button expand="block" fill="clear" [disabled]="busy()" (click)="done.emit()">{{ "Annuler" | translate }}</ion-button>
      </fieldset></form>
    }
  `,
  styles: [`
    :host { display: grid; gap: 14px; }
    .card { display: grid; gap: 8px; padding: 16px; border: 1px solid var(--ak-border); border-radius: 18px; background: var(--ak-surface); box-shadow: var(--ak-shadow-sm); }
    fieldset { display: grid; gap: 8px; margin: 0; padding: 0; border: 0; min-width: 0; }
    .concerned { background: var(--ak-gold-soft); border-color: color-mix(in srgb, var(--ak-gold) 35%, transparent); }
    .concerned small { color: var(--ak-text-2); font-weight: 700; }
    .value { margin: 0; display: flex; align-items: baseline; gap: 8px; }
    .value strong { font-family: var(--ak-font-display); font-size: 28px; color: var(--ak-gold-strong); font-variant-numeric: tabular-nums; }
    .value span { color: var(--ak-text-2); }
    .text { margin: 0; font-family: var(--ak-font-ar); font-size: 20px; line-height: 1.7; }
    label { margin-top: 4px; font-weight: 700; font-size: 14px; }
    .sent h2 { margin: 0; font-size: 18px; }
    .sent p, .hint { margin: 0; color: var(--ak-text-2); }
    .error { margin: 0; color: var(--ak-danger); }
  `]
})
export class ReportErrorComponent {
  readonly prefill = input.required<SupportPrefill>();
  /** Retour à l'écran d'origine (envoyé ou annulé). */
  readonly done = output<void>();
  /** Ouvre le centre d'aide sur Mes demandes. */
  readonly requests = output<void>();
  readonly auth = inject(AuthService);
  readonly i18n = inject(LanguageService);
  private readonly api = inject(SupportApi);
  readonly reasonOptions = Object.entries(supportReasons);
  readonly busy = signal(false);
  readonly sent = signal(false);
  readonly error = signal('');
  reason: SupportReason | '' = '';
  subject = '';
  message = '';

  constructor() {
    effect(() => {
      const prefill = this.prefill();
      untracked(() => { this.reason = ''; this.subject = prefill.subject; this.message = ''; this.sent.set(false); this.error.set(''); });
    });
  }

  systemLabel(system: string): string { return ({maghrebin: 'Maghrébin', oriental: 'Oriental'} as Record<string, string>)[system] ?? system; }

  async send(): Promise<void> {
    if (this.busy() || !this.auth.authenticated() || !this.reason) return;
    const owner = this.auth.userId(), prefill = this.prefill();
    this.busy.set(true); this.error.set('');
    try {
      await firstValueFrom(this.api.create({category: prefill.category, reason: this.reason, subject: this.subject, message: this.message, context: prefill.context}));
      if (this.auth.userId() === owner) this.sent.set(true);
    } catch (error) {
      this.error.set(error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
        ? error.error.message : 'Impossible de traiter la demande. Réessayez plus tard.');
    } finally {
      this.busy.set(false);
    }
  }
}
