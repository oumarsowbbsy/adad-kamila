import {TranslatePipe, TranslateErrorPipe} from './../../core/i18n/translation-pipes';
import {Component, effect, inject, signal, computed, untracked} from '@angular/core';
import {AnnouncementSettingsComponent} from '../announcements/announcement-settings.component';
import {FormsModule} from '@angular/forms';
import {AlertController, IonButton, IonSpinner} from '@ionic/angular';
import {HttpErrorResponse} from '@angular/common/http';
import {firstValueFrom} from 'rxjs';
import {AuthService} from '../../core/services/auth.service';
import {AccountStore} from '../../core/services/account.store';
import {NotificationsComponent} from '../notifications/notifications.component';
import {SubscriptionCardComponent} from './subscription-card.component';
import {PremiumOfferPreviewComponent} from './premium-offer-preview.component';
import {Language} from '../../core/services/account.api';
import {AbjadSystem} from '../../core/models/calculation.models';
import {ThemeService} from '../../core/services/theme.service';

@Component({
  selector: 'app-account-settings', standalone: true, imports: [AnnouncementSettingsComponent, NotificationsComponent, SubscriptionCardComponent, PremiumOfferPreviewComponent, TranslatePipe, TranslateErrorPipe, FormsModule, IonButton, IonSpinner],
  templateUrl: './account-settings.component.html', styleUrl: './account-settings.component.scss'
})
export class AccountSettingsComponent {
  /** Initiale affichée dans la pastille d'identité. */
  readonly initial = computed(() => (this.auth.displayName() || this.auth.email() || '?').trim().charAt(0).toUpperCase());
  readonly auth = inject(AuthService);
  readonly account = inject(AccountStore);
  readonly i18n = this.account.i18n;
  readonly theme = inject(ThemeService);
  private readonly alerts = inject(AlertController);
  readonly busy = signal(false);
  readonly message = signal('');
  readonly deleting = signal(false);
  confirmation = '';
  language: Language = 'fr';
  defaultSystem: AbjadSystem = 'maghrebin';
  constructor() {
    effect(() => {
      const preferences = this.account.preferences();
      this.auth.userId(); this.confirmation = ''; this.busy.set(false); this.message.set('');
      if (preferences) { this.language = preferences.language; this.defaultSystem = preferences.defaultSystem; }
    });
    const url = new URL(window.location.href);
    if (url.searchParams.has('accountDelete')) {
      this.deleting.set(true); url.searchParams.delete('accountDelete'); window.history.replaceState(null, '', url);
    }
    // Retour de « Confirmer mon identité » : on demande la confirmation finale dès que le compte est chargé.
    effect(() => {
      if (!this.deleting() || !this.auth.authenticated() || !this.account.preferences()) return;
      untracked(() => { this.deleting.set(false); void this.confirmDeletion(); });
    });
  }
  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    const owner = this.auth.userId(); this.busy.set(true); this.message.set('');
    try { await action(); }
    catch (error) {
      if (this.account.current(owner)) this.message.set(error instanceof HttpErrorResponse ? error.error?.message ?? 'Opération impossible. Réessayez.' : 'Opération impossible. Réessayez.');
    } finally { if (this.account.current(owner)) this.busy.set(false); }
  }
  async save(): Promise<void> {
    const preferences = this.account.preferences(); if (!preferences) return;
    const owner = this.auth.userId();
    await this.run(async () => {
      const result = await firstValueFrom(this.account.api.update(this.language, this.defaultSystem, preferences.revision));
      await this.account.accept(result, owner);
      if (this.account.current(owner)) this.message.set(this.i18n.t("Paramètres enregistrés."));
    });
  }
  /** Le clavier du téléphone met souvent une majuscule seule ou ajoute un espace : « Supprimer » ou « supprimer » suffit. */
  confirmed(): boolean { return this.confirmation.trim().toLocaleUpperCase('fr') === 'SUPPRIMER'; }
  /** Étape 1 : avertissement, puis nouvelle connexion pour confirmer l'identité. */
  async askDeletion(): Promise<void> {
    const t = (key: string) => this.i18n.t(key);
    if (!this.account.preferences()?.deletionAvailable) {
      const alert = await this.alerts.create({header: t('Supprimer mon compte'), message: t('La suppression du compte doit être activée par l’administrateur. Vous pouvez contacter le support depuis Aide.'), buttons: [t('Fermer')]});
      await alert.present(); return;
    }
    const alert = await this.alerts.create({
      header: t('Supprimer mon compte ?'), cssClass: 'delete-account-alert',
      message: t('Cette action est définitive : favoris, historique, paramètres, contributions et demandes au support seront effacés. Vos contributions publiées seront retirées. Toutes les sessions de ce compte seront fermées.')
        + ' ' + t('Vous allez d’abord confirmer votre identité.'),
      buttons: [{text: t('Annuler'), role: 'cancel'}, {text: t('Continuer'), role: 'destructive', handler: () => { void this.auth.reauthenticateForDeletion(); }}]
    });
    await alert.present();
  }

  /** Étape 2 (après la nouvelle connexion) : saisir SUPPRIMER, puis supprimer. */
  async confirmDeletion(): Promise<void> {
    const t = (key: string) => this.i18n.t(key);
    const alert = await this.alerts.create({
      header: t('Confirmer la suppression'), cssClass: 'delete-account-alert',
      message: t('Saisissez SUPPRIMER pour supprimer définitivement votre compte.'),
      inputs: [{name: 'confirmation', type: 'text', placeholder: 'SUPPRIMER', attributes: {autocapitalize: 'characters', autocorrect: 'off', spellcheck: false, autocomplete: 'off'}}],
      buttons: [{text: t('Annuler'), role: 'cancel'}, {text: t('Supprimer définitivement'), role: 'destructive', handler: (values: {confirmation?: string}) => {
        this.confirmation = values?.confirmation ?? '';
        if (!this.confirmed()) { alert.message = t('Saisissez SUPPRIMER pour supprimer définitivement votre compte.') + ' ' + t('Le mot saisi ne correspond pas.'); return false; }
        void this.deleteAccount(); return true;
      }}]
    });
    await alert.present();
  }

  async deleteAccount(): Promise<void> {
    if (!this.confirmed()) return;
    const owner = this.auth.userId();
    await this.run(async () => {
      const result = await firstValueFrom(this.account.api.deleteAccount());
      if (this.account.current(owner)) { this.account.deletion.set(result.status); this.account.watchDeletion(); }
    });
  }
}
