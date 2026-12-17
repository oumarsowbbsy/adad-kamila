import {ChangeDetectionStrategy, Component, inject} from '@angular/core';
import {IonButton, IonSpinner} from '@ionic/angular';
import {AuthService} from '../../core/services/auth.service';
import {TranslatePipe} from '../../core/i18n/translation-pipes';
import {SubscriptionApi} from '../../core/services/subscription.api';
import {SubscriptionCardComponent} from '../account/subscription-card.component';
import {SubscriptionLink} from './subscription-link';

/**
 * Version web (adadkamila.com/mobile) réservée aux administrateurs (demande du 14/12/2026) : les autres visiteurs
 * voient seulement une page de connexion, sans explication. L'API reste publique (les applications installées l'utilisent) :
 * ce n'est pas une protection des données, seulement l'accès à l'interface web.
 * Exception : l'abonnement ouvert depuis l'application iPhone (SubscriptionLink), seul contenu alors affiché.
 */
@Component({
  selector: 'app-web-access-gate', standalone: true, imports: [IonButton, IonSpinner, TranslatePipe, SubscriptionCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="gate">
      <img src="assets/icon/logo.svg" alt="" width="72" height="72">
      <h1>Adad Kamila</h1>
      @if (link.active()) {
        @if (subscriptions.handoff(); as h) {
          <p class="who">{{ 'Abonnement du compte {0}' | translate:[h.email] }}</p>
          <app-subscription-card></app-subscription-card>
        } @else if (link.opening() || (!auth.available() && !auth.error())) {
          <ion-spinner name="dots"></ion-spinner>
        } @else if (auth.authenticated()) {
          <app-subscription-card></app-subscription-card>
        } @else {
          <p>{{ 'Connectez-vous avec le compte de votre application pour vous abonner.' | translate }}</p>
          <ion-button [disabled]="!auth.available() || auth.busy()" (click)="auth.login()">{{ 'Se connecter' | translate }}</ion-button>
          <ion-button fill="outline" [disabled]="!auth.available() || auth.busy()" (click)="auth.register()">{{ 'Créer un compte' | translate }}</ion-button>
        }
      } @else if (!auth.available() && !auth.error()) {
        <ion-spinner name="dots"></ion-spinner>
      } @else {
        @if (auth.authenticated()) {
          <p class="who">{{ 'Ce compte ({0}) n’a pas accès à cette page.' | translate:[auth.email()] }}</p>
          <ion-button fill="outline" [disabled]="auth.busy()" (click)="auth.logout()">{{ 'Se déconnecter' | translate }}</ion-button>
        } @else {
          <ion-button [disabled]="!auth.available() || auth.busy()" (click)="auth.login()">{{ 'Se connecter' | translate }}</ion-button>
        }
      }
    </main>`,
  styles: [`
    :host { position: fixed; inset: 0; z-index: 10; overflow: auto; background: var(--ak-bg, #f6f1e7); color: var(--ak-text); }
    .gate { min-height: 100%; max-width: 460px; margin: 0 auto; padding: 48px 24px; display: grid; align-content: center; justify-items: center; gap: 14px; text-align: center; }
    img { border-radius: 18px; }
    h1 { margin: 0; font-size: 26px; font-weight: 800; }
    p { margin: 0; font-size: 15px; line-height: 1.55; color: var(--ak-text-2); }
    .who { font-size: 13.5px; }
    ion-button { width: 100%; --border-radius: 12px; font-weight: 800; }
    app-subscription-card { width: 100%; text-align: start; }
  `]
})
export class WebAccessGateComponent {
  readonly auth = inject(AuthService);
  readonly link = inject(SubscriptionLink);
  readonly subscriptions = inject(SubscriptionApi);
}
