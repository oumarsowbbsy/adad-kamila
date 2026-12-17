import {ShareService} from '../core/services/share.service';
import {AnnouncementBannerComponent} from '../features/announcements/announcement-banner.component';
import {AnnouncementsStore, AnnouncementTarget} from '../core/services/announcements.store';
import {Capacitor} from '@capacitor/core';
import {Clipboard} from '@capacitor/clipboard';
import {TranslatePipe, TranslateErrorPipe} from './../core/i18n/translation-pipes';
import {Component, Injector, ViewChild, afterNextRender, computed, effect, inject, signal, untracked} from '@angular/core';
import {NotificationsStore} from '../core/services/notifications.store';
import {NotificationBellComponent} from '../features/notifications/notification-bell.component';
import {CommonModule} from '@angular/common';

import {
  AlertController,
  IonButton,
  IonContent,
  IonHeader,
  IonFooter,
  IonTitle,
  IonSpinner,
  IonTextarea,
  IonToolbar
} from '@ionic/angular';

import {Camera, CameraResultType, CameraSource} from '@capacitor/camera';

import {AbjadCalculatorFacade} from '../features/calculator/services/abjad-calculator.facade';
import {AbjadCalculatorPort} from '../core/ports/abjad-calculator.port';
import {AbjadApiService} from '../core/services/abjad-api.service';
import {LanguageSwitcherComponent} from '../shared/components/language-switcher/language-switcher.component';
import {BrandLogoComponent} from '../shared/components/brand-logo/brand-logo.component';
import {ArabicKeyboardComponent} from '../shared/components/arabic-keyboard/arabic-keyboard.component';
import {ReverseSearchComponent, ReverseSearchPrefill} from '../features/reverse-search/reverse-search.component';
import {SearchHistoryComponent} from '../features/history/search-history.component';
import {ContributionsComponent} from '../features/contributions/contributions.component';
import {HelpComponent} from '../features/help/help.component';
import {ReportErrorComponent} from '../features/help/report-error.component';
import {SupportPrefill} from '../core/services/support.api';
import {SearchHistoryEntry} from '../core/services/search-history.api';
import {AuthService} from '../core/services/auth.service';
import {AccountStore} from '../core/services/account.store';
import {ThemeService} from '../core/services/theme.service';
import {AccountSettingsComponent} from '../features/account/account-settings.component';
import {ContactCardComponent} from '../shared/components/contact-card/contact-card.component';
import {FavoritesComponent} from '../features/favorites/favorites.component';
import {FavoriteButtonComponent} from '../features/favorites/favorite-button.component';
import {Favorite} from '../core/services/favorites.api';

import {ArabicOcrService} from '../core/services/arabic-ocr.service';
import {DictationButtonComponent} from '../shared/components/dictation-button/dictation-button.component';
import {hasPremiumIntent, rememberPremiumIntent} from '../features/account/subscription-card.component';
import {PremiumPaywallComponent} from '../features/account/premium-paywall.component';
import {ReverseSearchApi} from '../features/reverse-search/reverse-search.api';
import {firstValueFrom} from 'rxjs';
import {deleteSelection, replaceSelection, sanitizeArabicInput, TextEdit} from '../features/calculator/services/arabic-text-edit';


@Component({
  selector: 'app-home',
  standalone: true,
  templateUrl: './home.page.html',
  styleUrls: ['./home.page.scss'],
  imports: [
    TranslatePipe, TranslateErrorPipe, NotificationBellComponent,
    CommonModule, IonHeader, IonFooter, IonTitle, IonToolbar, IonContent,
    IonTextarea, IonButton, IonSpinner, ArabicKeyboardComponent,
    ReverseSearchComponent, SearchHistoryComponent, ContributionsComponent, HelpComponent, ReportErrorComponent,
    AccountSettingsComponent, ContactCardComponent, FavoritesComponent, FavoriteButtonComponent,
    BrandLogoComponent, LanguageSwitcherComponent, AnnouncementBannerComponent, DictationButtonComponent, PremiumPaywallComponent
  ],
  providers: [
    AbjadCalculatorFacade,
    {provide: AbjadCalculatorPort, useExisting: AbjadApiService}
  ]
})
export class HomePage {
  @ViewChild(IonContent) private content?: IonContent;
  readonly notifications = inject(NotificationsStore);
  private readonly announcements = inject(AnnouncementsStore);
  private readonly alerts = inject(AlertController);
  readonly notificationContribution = signal<string | null>(null);
  readonly notificationSupport = signal<string | null>(null);
  @ViewChild('calculatorInput') private calculatorInput?: IonTextarea;
  readonly state = inject(AbjadCalculatorFacade);
  private readonly sharing = inject(ShareService);
  readonly auth = inject(AuthService);
  readonly account = inject(AccountStore);
  readonly theme = inject(ThemeService);
  readonly i18n = this.account.i18n;
  readonly keyboardVisible = signal(false);
  readonly detailsVisible = signal(false);
  readonly activeTab = signal<'calculer' | 'scanner' | 'trouver' | 'historique' | 'contributions' | 'aide' | 'favoris'>('calculer');
  readonly supportPrefill = signal<SupportPrefill | null>(null);
  openHelp(prefill: SupportPrefill | null = null): void { this.supportPrefill.set(prefill); this.selectTab('aide'); }
  /** Signalement d'une erreur sur sa propre page ; l'écran d'origine (ex. résultats d'Istikhradj) est conservé. */
  readonly reportPrefill = signal<SupportPrefill | null>(null);
  private reportHistory = false;
  private reportScroll = 0;
  async openReport(prefill: SupportPrefill): Promise<void> {
    if (!this.reportPrefill()) {
      this.reportScroll = (await this.content?.getScrollElement())?.scrollTop ?? 0;
      try { history.pushState({adadReport: true}, ''); this.reportHistory = true; } catch { this.reportHistory = false; }
    }
    this.reportPrefill.set(prefill);
    void this.content?.scrollToTop(0);
  }
  closeReport(restoreScroll = true): void {
    if (!this.reportPrefill()) return;
    this.reportPrefill.set(null);
    if (this.reportHistory) { this.reportHistory = false; history.back(); }
    // Retour à la position de lecture (ex. la carte signalée) une fois l'écran d'origine réaffiché.
    const top = this.reportScroll;
    if (restoreScroll) setTimeout(() => void this.content?.scrollToPoint(0, top, 0));
  }
  /**
   * Fenêtre Premium aussi sur Historique, Contribuer et Favoris quand les essais gratuits d'Istikhradj sont
   * épuisés (comme sur l'onglet Istikhradj) : proposée à chaque ouverture de l'un de ces onglets.
   */
  private readonly reverseSearchApi = inject(ReverseSearchApi);
  readonly paywallOpen = signal(false);
  readonly paywallLimit = signal<number | null>(null);
  private paywallCheck = 0;
  private async offerPremiumIfExhausted(): Promise<void> {
    const check = ++this.paywallCheck;
    try {
      const quota = await firstValueFrom(this.reverseSearchApi.getQuota());
      const tab = this.activeTab();
      if (check !== this.paywallCheck || this.settingsOpen() || (tab !== 'historique' && tab !== 'contributions' && tab !== 'favoris')) return;
      if (!quota.unlimited && quota.remaining === 0) { this.paywallLimit.set(quota.limit ?? null); this.paywallOpen.set(true); }
    } catch { /* statut indisponible : pas de proposition */ }
  }
  /** « S'abonner », compte connecté : « Mon compte » s'ouvre sur le paiement de la carte Premium. */
  subscribeFromPaywall(): void {
    this.paywallOpen.set(false);
    rememberPremiumIntent();
    this.settingsVisible.set(true);
  }
  readonly settingsVisible = signal(false);
  private readonly navTabs = ['calculer', 'trouver', 'scanner', 'historique', 'contributions', 'favoris'] as const;
  /** Position de l'onglet actif dans la barre du bas (-1 : aucun, ex. Aide ou Paramètres). */
  readonly navIndex = computed(() => this.settingsOpen() ? -1 : (this.navTabs as readonly string[]).indexOf(this.activeTab()));
  /** Les paramètres occupent tout l'écran : ouverts à la demande ou imposés pendant une suppression de compte. */
  readonly settingsOpen = computed(() => this.settingsVisible() || this.account.deletion() !== 'NONE');
  readonly replaySearch = signal<ReverseSearchPrefill | null>(null);
  readonly canSearchCalculation = computed(() => {
    const calculation = this.state.result();
    return !this.state.loading() && !!calculation && Number.isSafeInteger(calculation.value) && calculation.value > 0
      && (calculation.system === 'maghrebin' || calculation.system === 'oriental');
  });
  private defaultsKey = '';
  constructor() {
    // Retour du navigateur ou bouton retour Android : ferme d'abord la page de signalement.
    window.addEventListener('popstate', () => {
      if (this.reportHistory && !(history.state as {adadReport?: boolean} | null)?.adadReport) { this.reportHistory = false; this.closeReport(); }
    });
    document.addEventListener('ionBackButton', event => {
      if (this.reportPrefill()) (event as CustomEvent<{register: (priority: number, handler: () => void) => void}>).detail.register(160, () => this.closeReport());
    });
    effect(() => { const event = this.notifications.opened(); if (event) untracked(() => {
      if (event.kind === 'SUBSCRIPTION') this.settingsVisible.set(true);
      else if (event.kind === 'CONTRIBUTION') { this.selectTab('contributions'); this.notificationContribution.set(event.objectId); }
      else { this.selectTab('aide'); this.notificationSupport.set(event.objectId); }
    }); });
    this.settingsVisible.set(new URL(window.location.href).searchParams.has('accountDelete') || new URL(window.location.href).searchParams.has('notification') && !this.auth.authenticated());
    // Résultat du calcul : l'écran descend jusqu'à la carte si elle est sous l'écran (bouton « Istikhradj » visible).
    const injector = inject(Injector);
    effect(() => {
      if (!this.state.result()) return;
      afterNextRender(() => document.querySelector<HTMLElement>('.result-card')?.scrollIntoView?.({behavior: 'smooth', block: 'nearest'}), {injector});
    });
    effect(() => {
      const preferences = this.account.preferences(), owner = this.auth.userId();
      const key = owner + ':' + (preferences?.defaultSystem ?? 'maghrebin');
      if (preferences && key !== this.defaultsKey) { this.defaultsKey = key; this.state.selectSystem(preferences.defaultSystem); }
      if (!owner) this.defaultsKey = '';
    });
    effect(() => {
      if (this.account.deletion() !== 'NONE') {
        this.state.clearText(); this.replaySearch.set(null); this.settingsVisible.set(true);
      }
    });
    // « S'abonner » choisi avant la connexion : au retour, « Mon compte » s'ouvre sur le paiement de la carte Premium.
    effect(() => { if (this.auth.authenticated() && hasPremiumIntent()) untracked(() => this.settingsVisible.set(true)); });
    // Application installée : propose une fois de recevoir les annonces, peu après l'ouverture.
    if (Capacitor.isNativePlatform()) setTimeout(() => void this.offerPush(), 2500);
  }

  /** Une seule fois par installation ; « Activer » déclenche la demande d'autorisation du système. */
  private async offerPush(): Promise<void> {
    if (this.settingsVisible() || !(await this.announcements.shouldOfferPush()) || await this.alerts.getTop()) return;
    this.announcements.markPushOffered();
    const t = (key: string) => this.i18n.t(key);
    const alert = await this.alerts.create({
      header: t('Recevoir les annonces ?'),
      message: t('Activez les notifications pour être informé des nouveautés et des annonces de l’équipe Adad Kamila. Vous pourrez changer d’avis à tout moment dans les réglages.'),
      buttons: [{text: t('Plus tard'), role: 'cancel'}, {text: t('Activer'), handler: () => { void this.announcements.enablePush().then(() => this.notifications.restorePush()); }}]
    });
    await alert.present();
  }

  resumeFavorite(entry: Favorite): void {
    if (!this.auth.authenticated()) return;
    if ((entry.kind === 'TEXT' || entry.kind === 'CALCULATION') && entry.data.text) {
      this.selectTab('calculer'); this.state.resume(entry.data.text, entry.data.system);
    } else if (entry.kind === 'NUMBER' || entry.kind === 'SEARCH') {
      this.selectTab('trouver'); this.replaySearch.set({value: entry.data.value, system: entry.data.system, categories: entry.data.categories ?? [], filters: entry.data.filters});
    }
  }

  private readonly ocrService = inject(ArabicOcrService);

  readonly ocrBusy = signal(false);
  readonly ocrProgress = signal(0);
  readonly ocrReviewVisible = signal(false);
  readonly ocrImage = signal<string | null>(null);
  readonly ocrText = signal('');
  readonly ocrError = signal<string | null>(null);
  readonly ocrNotice = signal<string | null>(null);

  onTextInput(event: CustomEvent<{ value?: string | null }>): void {
    const raw = event.detail?.value ?? '';
    const sanitized = this.state.setText(raw);
    const textarea = event.target as HTMLIonTextareaElement | null;
    if (textarea && textarea.value !== sanitized) {
      textarea.value = sanitized;
    }
    this.detailsVisible.set(false);
  }

  async toggleKeyboard(): Promise<void> {
    this.keyboardVisible.update(value => !value);
    const input = await this.calculatorInput?.getInputElement();
    if (!input) return;
    input.inputMode = this.keyboardVisible() ? 'none' : 'text';
    if (this.keyboardVisible()) input.focus({preventScroll: true});
    else input.blur();
  }

  /** Texte dicté : ajouté à la fin du texte existant, séparé par une espace. */
  async appendDictated(text: string): Promise<void> {
    const current = this.state.text();
    const sanitized = this.state.setText(current && !/\s$/.test(current) ? `${current} ${text}` : current + text);
    this.detailsVisible.set(false);
    const input = await this.calculatorInput?.getInputElement();
    if (input) { input.value = sanitized; input.setSelectionRange(sanitized.length, sanitized.length); }
  }

  insertFromKeyboard(character: string): void {
    void this.editFromKeyboard((text, start, end) => replaceSelection(text, start, end, character));
  }

  backspaceFromKeyboard(): void {
    void this.editFromKeyboard(deleteSelection);
  }

  private async editFromKeyboard(edit: (text: string, start: number, end: number) => TextEdit): Promise<void> {
    const input = await this.calculatorInput?.getInputElement();
    const text = this.state.text();
    const changed = edit(text, input?.selectionStart ?? text.length, input?.selectionEnd ?? text.length);
    const sanitized = this.state.setText(changed.text);
    this.detailsVisible.set(false);
    if (!input) return;
    const caret = Math.min(sanitized.length, sanitizeArabicInput(changed.text.slice(0, changed.caret)).value.length);
    input.value = sanitized;
    input.inputMode = 'none';
    input.focus({preventScroll: true});
    input.setSelectionRange(caret, caret);
  }

  toggleDetails(): void {
    this.detailsVisible.update(value => !value);
  }

  readonly shareMessage = signal('');

  /** Partage natif du calcul direct (CDC §61) : texte, valeur, système et texte normalisé. */
  async shareCalculation(): Promise<void> {
    const c = this.state.result();
    if (!c) return;
    const system = this.i18n.t(c.system === 'oriental' ? 'Oriental' : 'Maghrébin');
    const text = [c.original, `= ${c.value}`, this.i18n.t('Système : {0}', [system]),
      `${this.i18n.t('Texte normalisé')} : ${c.normalized}`, '', this.i18n.t('Partagé depuis Adad Kamila')].join('\n');
    const outcome = await this.sharing.share(`${c.original} = ${c.value}`, text);
    this.shareMessage.set(outcome === 'copied' ? 'Partage indisponible sur cet appareil : la fiche a été copiée.'
      : outcome === 'failed' ? 'Impossible de partager la fiche.' : '');
  }

  searchCalculation(): void {
    const calculation = this.state.result();
    if (!calculation || !this.canSearchCalculation()) return;
    this.selectTab('trouver');
    this.replaySearch.set({
      value: calculation.value,
      system: calculation.system === 'oriental' ? 'oriental' : 'maghrebin',
      categories: []
    });
  }

  selectTab(tab: 'calculer' | 'scanner' | 'trouver' | 'historique' | 'contributions' | 'aide' | 'favoris'): void {
    this.closeReport(false);
    void this.content?.scrollToTop(0);
    this.notificationContribution.set(null); this.notificationSupport.set(null);
    this.replaySearch.set(null);
    this.activeTab.set(tab);
    this.settingsVisible.set(false);
    this.keyboardVisible.set(false);
    this.paywallOpen.set(false); this.paywallCheck++;
    if (tab === 'historique' || tab === 'contributions' || tab === 'favoris') void this.offerPremiumIfExhausted();
  }

  resumeHistory(entry: SearchHistoryEntry): void {
    if (!this.auth.authenticated()) return;
    if (entry.kind === 'CALCULATION' && entry.text) {
      this.selectTab('calculer');
      this.detailsVisible.set(false);
      this.state.resume(entry.text, entry.system);
    } else if (entry.kind === 'REVERSE_SEARCH') {
      this.selectTab('trouver');
      this.replaySearch.set({value: entry.value, system: entry.system, categories: entry.categories, filters: entry.filters});
    }
  }

  /** Lien « En savoir plus » d'une annonce vers un écran de l'application. */
  openAnnouncementTarget(target: Exclude<AnnouncementTarget, {kind: 'web'} | null>): void {
    if (target.kind === 'settings') {
      if (!this.settingsVisible()) this.toggleSettings();
      return;
    }
    const tabs = ['calculer', 'scanner', 'trouver', 'historique', 'contributions', 'aide', 'favoris'] as const;
    const tab = tabs.find(value => value === target.tab);
    if (tab) this.selectTab(tab);
  }

  toggleSettings(): void {
    this.closeReport(false);
    void this.content?.scrollToTop(0);
    this.keyboardVisible.set(false);
    this.settingsVisible.update(value => !value);
  }

  readonly clipboardMessage = signal('');
  private clipboardTimer: ReturnType<typeof setTimeout> | undefined;

  /** Copie le texte saisi dans le presse-papiers. */
  async copyText(): Promise<void> {
    const text = this.state.text();
    if (!text) return;
    try { await Clipboard.write({string: text}); this.showClipboardMessage('Texte copié.'); }
    catch { this.showClipboardMessage('Impossible de copier le texte.'); }
  }

  /** Colle le presse-papiers à la place du curseur (ou de la sélection) ; seules les lettres arabes sont gardées. */
  async pasteText(): Promise<void> {
    let pasted = '';
    try { const content = await Clipboard.read(); pasted = typeof content?.value === 'string' ? content.value : ''; }
    catch { this.showClipboardMessage('Impossible de lire le presse-papiers.'); return; }
    if (!pasted.trim()) { this.showClipboardMessage('Le presse-papiers est vide.'); return; }
    const input = await this.calculatorInput?.getInputElement();
    const text = this.state.text();
    const changed = replaceSelection(text, input?.selectionStart ?? text.length, input?.selectionEnd ?? text.length, pasted);
    const sanitized = this.state.setText(changed.text);
    this.detailsVisible.set(false);
    this.showClipboardMessage('');
    if (!input) return;
    const caret = Math.min(sanitized.length, sanitizeArabicInput(changed.text.slice(0, changed.caret)).value.length);
    input.value = sanitized;
    input.setSelectionRange(caret, caret);
  }

  private showClipboardMessage(message: string): void {
    clearTimeout(this.clipboardTimer);
    this.clipboardMessage.set(message);
    if (message) this.clipboardTimer = setTimeout(() => this.clipboardMessage.set(''), 3000);
  }

  clearText(): void {
    this.state.clearText();
    this.detailsVisible.set(false);
  }

  async openOcr(source: 'camera' | 'gallery'): Promise<void> {
    if (this.ocrBusy()) return;

    this.ocrBusy.set(true);
    this.ocrError.set(null);
    this.ocrNotice.set(null);
    this.ocrProgress.set(0);
    this.keyboardVisible.set(false);

    try {
      const photo = await Camera.getPhoto({
        source: source === 'camera' ? CameraSource.Camera : CameraSource.Photos,
        resultType: CameraResultType.Uri,
        quality: 95,
        width: 2000,
        height: 2000,
        correctOrientation: true,
        allowEditing: false,
        saveToGallery: false
      });

      if (!photo.webPath) {
        throw new Error('Image indisponible');
      }

      this.ocrImage.set(photo.webPath);
      this.ocrText.set('');
      this.ocrReviewVisible.set(true);

      const text = await this.ocrService.extractText(photo.webPath, progress => this.ocrProgress.set(progress));
      this.ocrText.set(text);

      if (!text) {
        this.ocrNotice.set('Aucun texte détecté. Vous pouvez saisir le texte ou choisir une autre photo.');
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const cancelled = /cancel|annul/i.test(message);

      if (!cancelled) {
        this.ocrError.set('Impossible de lire cette image. Vérifiez les autorisations et essayez avec une photo nette.');
      }
    } finally {
      this.ocrBusy.set(false);
    }
  }

  onOcrTextInput(event: CustomEvent<{ value?: string | null }>): void {
    this.ocrText.set(event.detail?.value ?? '');
    this.ocrNotice.set(null);
  }

  validateOcrText(): void {
    if (this.ocrBusy()) return;

    const text = this.ocrText().trim();
    if (!text) return;

    const acceptedText = this.state.setText(text);
    this.detailsVisible.set(false);

    if (!acceptedText.trim()) {
      this.ocrNotice.set('Le texte ne contient aucun caractère accepté par le calculateur. Corrigez-le avant de continuer.');
      return;
    }

    if (acceptedText !== text) {
      this.ocrText.set(acceptedText);
      this.ocrNotice.set('Le calculateur a filtré certains caractères. Vérifiez ce texte puis validez à nouveau.');
      return;
    }

    this.closeOcrReview();
    this.selectTab('calculer');
  }

  closeOcrReview(): void {
    if (this.ocrBusy()) return;

    this.ocrReviewVisible.set(false);
    this.ocrImage.set(null);
    this.ocrText.set('');
    this.ocrNotice.set(null);
    this.ocrError.set(null);
  }
}
