import {ShareService} from '../../core/services/share.service';
import {MultiNumberSearchComponent, parseSingleNumber} from './multi-number-search.component';
import {DictationButtonComponent} from '../../shared/components/dictation-button/dictation-button.component';
import {dictatedNumber, dictationLocale} from '../../core/services/dictation.service';
import {LocalizedValidationDirective} from './../../core/i18n/localized-validation.directive';
import {inject as languageInject} from '@angular/core';
import {LanguageService} from './../../core/services/language.service';
import {TranslatePipe, TranslateErrorPipe} from './../../core/i18n/translation-pipes';
import {ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, Input, OnInit, afterNextRender, computed, effect, inject, signal, output, untracked, viewChild} from '@angular/core';
import {SupportPrefill} from '../../core/services/support.api';
import {HttpErrorResponse} from '@angular/common/http';
import {FormsModule} from '@angular/forms';
import {firstValueFrom} from 'rxjs';
import {IonButton, IonSpinner} from '@ionic/angular';
import {AuthService} from '../../core/services/auth.service';
import {ReverseSearchAccess} from './reverse-search.api';
import {SubscriptionCardComponent} from '../account/subscription-card.component';
import {PremiumOfferPreviewComponent} from '../account/premium-offer-preview.component';
import {PremiumPaywallComponent} from '../account/premium-paywall.component';
import {ALL_PUBLISHED_CATEGORIES, CLASSIFICATIONS, Classification, EngineResult, PublishedCategory, PublishedCorrespondence, ReverseSearchApi, SearchFilters} from './reverse-search.api';
import {orderPublishedResults} from './published-result-order';
import {FavoriteButtonComponent} from '../favorites/favorite-button.component';
import {AccountStore} from '../../core/services/account.store';
import {CountUpComponent} from '../../shared/components/count-up/count-up.component';

/** Carte affichée : correspondance enregistrée (fiche complète) ou résultat calculé par le moteur. */
export interface ResultItem {
  key: string;
  classification: Classification;
  published?: PublishedCorrespondence;
  generated?: EngineResult;
}
export type ClassificationFilter = 'ALL' | Classification;

/** Libellé d'une carte (singulier) et d'un filtre (pluriel), CDC §16 et §26. */
const CLASSIFICATION_LABELS: Record<Classification, {one: string; many: string}> = {
  TALSAM: {one: 'Talsam', many: 'Talsams'},
  ALLAH_NAMES: {one: 'Nom d’ALLAH', many: 'Noms d’ALLAH'},
  PROPHET_NAMES: {one: 'Nom du Prophète ﷺ', many: 'Noms du Prophète ﷺ'},
  SALAWAT: {one: 'Salat Alan Naby ﷺ', many: 'Salat Alan Naby ﷺ'},
  QURAN: {one: 'Coran', many: 'Coran'},
  INVOCATIONS: {one: 'Invocation', many: 'Invocations'},
  WORDS: {one: 'Mot', many: 'Mots'},
  EXPRESSIONS: {one: 'Expression', many: 'Expressions'},
  COMBINATION: {one: 'Combinaison', many: 'Combinaisons'},
  MULTIPLICATION: {one: 'Multiplication d’un élément', many: 'Multiplications'},
  NAME_COMBINATION: {one: 'Combinaison de noms', many: 'Combinaisons de noms'},
  QURAN_COMBINATION: {one: 'Combinaison coranique', many: 'Combinaisons coraniques'},
  MIXED_COMBINATION: {one: 'Combinaison mixte', many: 'Combinaisons mixtes'}
};
const SACRED: readonly string[] = ['ALLAH_NAMES', 'PROPHET_NAMES', 'SALAWAT', 'TALSAM'];

/** Classification d'une ancienne réponse sans champ serveur. */
function publishedClassification(result: PublishedCorrespondence): Classification {
  if (result.payload.classification) return result.payload.classification;
  if (result.category !== 'COMBINATIONS') return result.category;
  const parts = result.payload.components?.length ?? 0;
  if (result.payload.type === 'MULTIPLIER' || parts === 1) return 'MULTIPLICATION';
  return parts ? 'MIXED_COMBINATION' : 'COMBINATION';
}

/**
 * Priorité dans un même type : noms d'Allah seuls d'abord, puis sommes sans multiplication (§22),
 * moins d'éléments, plus petits coefficients.
 */
/** Correspondances d'un seul élément : présentées en tête, dans l'ordre des catégories (§16). */
const EXACT_CLASSIFICATIONS: ReadonlySet<Classification> = new Set<Classification>(
  ['TALSAM', 'ALLAH_NAMES', 'PROPHET_NAMES', 'SALAWAT', 'QURAN', 'INVOCATIONS', 'WORDS', 'EXPRESSIONS']);

/**
 * Simplicité d'une combinaison (§22), même règle que le classement du moteur :
 * niveau (somme simple, puis multiplications de plus en plus lourdes), nombre d'éléments,
 * plus grand coefficient, puis répétitions.
 */
export function simplicity(parts: readonly {multiplier: number}[], hasMultipliers?: boolean): number[] {
  const multiplied = hasMultipliers ?? parts.some(part => part.multiplier > 1);
  const max = Math.max(1, ...parts.map(part => part.multiplier));
  const count = parts.length;
  const tier = !multiplied ? 1 : count === 0 ? 5 : count === 1 && max <= 3 ? 2 : max <= 3 ? 3 : max <= 4 ? 4 : 5;
  return [tier, Math.max(1, count), max, parts.reduce((sum, part) => sum + part.multiplier - 1, 0)];
}

/** Simplicité d'abord ; à simplicité égale, les noms d'Allah seuls (CDC §16 H) passent devant. */
function itemSimplicity(item: ResultItem): number[] {
  if (item.published) return [...simplicity(item.published.payload.components ?? [], item.published.payload.hasMultipliers), 0];
  const parts = item.generated!.components;
  const allahOnly = parts.length > 0 && parts.every(part => part.category === 'ALLAH_NAMES');
  return [...simplicity(parts), allahOnly ? 0 : 1];
}

export interface ReverseSearchPrefill {
  filters?: SearchFilters;
  value: number;
  system: 'maghrebin' | 'oriental';
  categories: PublishedCategory[];
}

@Component({
  selector: 'app-reverse-search',
  standalone: true,
  imports: [DictationButtonComponent, LocalizedValidationDirective, TranslatePipe, TranslateErrorPipe, FormsModule, IonButton, IonSpinner, FavoriteButtonComponent, SubscriptionCardComponent, PremiumOfferPreviewComponent, PremiumPaywallComponent, MultiNumberSearchComponent, CountUpComponent],
  templateUrl: './reverse-search.component.html',
  styleUrls: ['./reverse-search.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ReverseSearchComponent implements OnInit {
  readonly i18n = languageInject(LanguageService);
  readonly report = output<SupportPrefill>();
  readonly account = inject(AccountStore);
  reportResult(result: PublishedCorrespondence): void {
    this.report.emit({category: 'RESULT_REPORT', subject: this.i18n.t('Erreur sur un Istikhradj de {0}', [result.value]),
      context: {kind: 'PUBLISHED', resultId: result.id, observedValue: result.value,
        system: this.searched()?.system, text: result.payload.original}});
  }
  @Input() initialSearch: ReverseSearchPrefill | null = null;
  private readonly api = inject(ReverseSearchApi);
  private readonly sharing = inject(ShareService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly resultsPanel = viewChild<ElementRef<HTMLElement>>('resultsPanel');
  private readonly track = viewChild<ElementRef<HTMLElement>>('track');
  /** Carte centrée dans le carrousel horizontal des résultats. */
  readonly activeIndex = signal(0);
  /** Recherche d'un seul nombre ou multi-nombres : bascule en haut de l'écran plutôt qu'en bas de page. */
  readonly mode = signal<'single' | 'multi'>('single');
  /** Résultats affichés sur leur propre page ; « Nouvelle recherche », le bouton retour Android ou du navigateur la ferment. */
  readonly resultsOpen = signal(false);
  /** Mode à retrouver en revenant des résultats (une recherche ouverte depuis le multi-nombres y revient). */
  private returnMode: 'single' | 'multi' = 'single';
  /** Entrée d'historique ajoutée à l'ouverture des résultats, pour que « retour » revienne à la saisie. */
  private historyPushed = false;
  private scrollFrame = 0;
  readonly auth = inject(AuthService);
  readonly remaining = signal<number | null>(null);
  /** Nombre de recherches gratuites réglé par l'administrateur (null : pas de limite). */
  readonly limit = signal<number | null>(null);
  readonly quotaLoading = signal(true);
  /** Qui consomme la recherche ; la recherche inverse est réservée aux abonnés Premium après les essais gratuits. */
  readonly access = signal<ReverseSearchAccess>('GUEST');
  readonly unlimited = signal(false);
  readonly quotaReached = computed(() => !this.unlimited() && this.remaining() === 0);
  /** Fenêtre Premium : ouverte automatiquement une fois quand les essais gratuits sont épuisés (retour client du 25/11/2026). */
  readonly paywallOpen = signal(false);
  private paywallShown = false;
  private readonly subscriptionCard = viewChild(SubscriptionCardComponent);
  private readonly paywallTrigger = effect(() => {
    if (this.quotaReached() && !this.paywallShown) untracked(() => { this.paywallShown = true; this.paywallOpen.set(true); });
  });
  private quotaOwner: string | null | undefined = undefined;
  /** Libellés affichés sur les cartes ; la recherche porte toujours sur toutes les catégories. */
  private readonly categoryLabels: {value: PublishedCategory; label: string}[] = [
    {value: 'TALSAM', label: 'Talsam'},
    {value: 'ALLAH_NAMES', label: "Nom d’ALLAH"},
    {value: 'PROPHET_NAMES', label: 'Nom du Prophète ﷺ'},
    {value: 'SALAWAT', label: 'Salat Alan Naby ﷺ'},
    {value: 'QURAN', label: 'Coran'},
    {value: 'INVOCATIONS', label: 'Invocations'},
    {value: 'WORDS', label: 'Mots'},
    {value: 'COMBINATIONS', label: 'Combinaison'},
    {value: 'EXPRESSIONS' as PublishedCategory, label: 'Expression'}
  ];
  /** Version Play Store : pas d'invitation à s'abonner. */

  /** « S'abonner » dans la fenêtre Premium, compte connecté : ouvre le paiement de la carte Premium. */
  subscribeFromPaywall(): void {
    this.paywallOpen.set(false);
    this.subscriptionCard()?.open();
  }
  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly copyMessage = signal('');
  /** Istikhradj chargés à l'ouverture, par talsam publié : null pendant le chargement, 'error' en cas d'échec. */
  /** Correspondances enregistrées, avec leur fiche complète. */
  readonly results = signal<PublishedCorrespondence[]>([]);
  /** Correspondances et combinaisons calculées par le moteur, dans l'ordre déterministe du serveur. */
  readonly generated = signal<EngineResult[]>([]);
  readonly classificationFilter = signal<ClassificationFilter>('ALL');
  readonly searched = signal<ReverseSearchPrefill | null>(null);
  /**
   * Classement : les correspondances d'un seul élément d'abord, par catégorie (§16) ; puis toutes les
   * combinaisons et multiplications de la plus simple à la plus complexe (§22), quel que soit leur type
   * (retour client du 19/11/2026 : la simplicité passe avant tout). À simplicité égale, les noms d'Allah
   * seuls (§16 H) puis l'ordre des types départagent.
   */
  readonly items = computed<ResultItem[]>(() => {
    const items: ResultItem[] = [
      ...orderPublishedResults(this.results()).map(published => ({key: `p:${published.id}`, classification: publishedClassification(published), published})),
      ...this.generated().map((generated, index) => ({key: `g:${index}:${generated.expression}`, classification: generated.classification, generated}))
    ];
    return items.map((item, index) => ({item, index})).sort((a, b) => {
      const exactA = EXACT_CLASSIFICATIONS.has(a.item.classification), exactB = EXACT_CLASSIFICATIONS.has(b.item.classification);
      if (exactA !== exactB) return exactA ? -1 : 1;
      if (!exactA) {
        const left = itemSimplicity(a.item), right = itemSimplicity(b.item);
        for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return left[i] - right[i];
      }
      const group = CLASSIFICATIONS.indexOf(a.item.classification) - CLASSIFICATIONS.indexOf(b.item.classification);
      return group || a.index - b.index;
    }).map(entry => entry.item);
  });
  readonly counts = computed(() => {
    const counts: Partial<Record<Classification, number>> = {};
    for (const item of this.items()) counts[item.classification] = (counts[item.classification] ?? 0) + 1;
    return counts;
  });
  /** Filtres §26 proposés : uniquement les classifications présentes dans les résultats. */
  readonly filters = computed<ClassificationFilter[]>(() => ['ALL', ...CLASSIFICATIONS.filter(value => this.counts()[value])]);
  readonly visibleResults = computed(() => {
    const filter = this.classificationFilter();
    return filter === 'ALL' ? this.items() : this.items().filter(item => item.classification === filter);
  });
  /** Saisie brute : chiffres latins, arabes (٠-٩) ou persans (۰-۹), selon le clavier du téléphone. */
  numberText = '';
  get numberValue(): number | null { return parseSingleNumber(this.numberText); }
  set numberValue(value: number | null) { this.numberText = value === null ? '' : String(value); }
  system: 'maghrebin' | 'oriental' = 'maghrebin';
  systemChosen = false;
  constructor() {
    // Nouvelle liste (recherche ou filtre) : revenir à la première carte.
    effect(() => {
      this.visibleResults();
      this.activeIndex.set(0);
      this.track()?.nativeElement.scrollTo?.({left: 0});
    });
    this.destroyRef.onDestroy(() => cancelAnimationFrame(this.scrollFrame));
    // Retour du navigateur : ferme la page des résultats au lieu de quitter l'écran.
    // On revient sur l'entrée des résultats (ex. depuis la page de signalement) : ils restent ouverts.
    const onPopState = () => {
      if (!this.historyPushed || (history.state as {adadResults?: boolean} | null)?.adadResults) return;
      this.historyPushed = false; this.closeResults();
    };
    window.addEventListener('popstate', onPopState);
    // Bouton retour Android (Ionic) : prioritaire sur la navigation tant que les résultats sont ouverts.
    const onHardwareBack = (event: Event) => {
      if (!this.resultsOpen()) return;
      (event as CustomEvent<{register: (priority: number, handler: () => void) => void}>).detail.register(150, () => this.closeResults());
    };
    document.addEventListener('ionBackButton', onHardwareBack);
    this.destroyRef.onDestroy(() => {
      window.removeEventListener('popstate', onPopState);
      document.removeEventListener('ionBackButton', onHardwareBack);
    });
    // Connexion, déconnexion ou changement de compte : les essais et l'accès Premium changent.
    effect(() => {
      const owner = this.auth.userId();
      if (this.quotaOwner !== undefined && owner !== this.quotaOwner) void this.loadQuota();
    });
    // Retour depuis WhatsApp : l'abonnement a pu être activé entre-temps.
    const onVisible = () => { if (document.visibilityState === 'visible' && this.quotaReached()) void this.loadQuota(); };
    document.addEventListener('visibilitychange', onVisible);
    this.destroyRef.onDestroy(() => document.removeEventListener('visibilitychange', onVisible));
    effect(() => {
      const preferences = this.account.preferences();
      if (preferences && !this.initialSearch && !this.systemChosen && !this.searched() && !this.loading()) this.system = preferences.defaultSystem;
    });
  }

  async ngOnInit(): Promise<void> {
    this.system = this.account.preferences()?.defaultSystem ?? 'maghrebin';
    if (this.initialSearch) {
      this.numberValue = this.initialSearch.value;
      this.system = this.initialSearch.system;
    }
    await this.loadQuota();
    if (this.initialSearch) await this.search();
  }

  async loadQuota(): Promise<void> {
    this.quotaOwner = this.auth.userId();
    try {
      const quota = await firstValueFrom(this.api.getQuota());
      if (this.destroyRef.destroyed) return;
      this.remaining.set(quota.remaining);
      this.limit.set(quota.limit ?? null);
      this.unlimited.set(quota.unlimited);
      this.access.set(quota.access ?? (quota.unlimited ? 'PREMIUM' : this.auth.authenticated() ? 'ACCOUNT' : 'GUEST'));
    } catch {
      // Search requests enforce the server quota even if this status request fails.
    } finally {
      this.quotaLoading.set(false);
    }
  }

  /** Depuis la recherche multi-nombres : affiche la recherche détaillée d'un des nombres. */
  openNumber(target: {value: number; system: 'maghrebin' | 'oriental'}): void {
    this.returnMode = 'multi';
    this.mode.set('single');
    this.numberValue = target.value;
    this.system = target.system;
    this.systemChosen = true;
    void this.search();
  }

  /** Langue de la dictée du nombre : celle de l'application. */
  readonly dictationLocale = computed(() => dictationLocale(this.i18n.language()));

  /** Nombre énoncé à voix haute : il remplit le champ et lance la recherche (retour client du 18/11/2026). */
  async searchDictated(text: string): Promise<void> {
    const value = dictatedNumber(text);
    if (value === null) { this.errorMessage.set('Aucun nombre reconnu. Dites le nombre chiffre par chiffre ou saisissez-le.'); return; }
    this.numberText = String(value);
    await this.search();
  }

  async search(): Promise<void> {
    if (this.loading() || this.quotaLoading() || this.quotaReached()) return;
    const value = this.numberValue;
    if (value === null || !Number.isSafeInteger(value) || value <= 0) {
      this.errorMessage.set('Veuillez saisir un nombre entier positif.');
      return;
    }
    this.loading.set(true);
    this.errorMessage.set('');
    this.copyMessage.set('');
    this.results.set([]);
    this.generated.set([]);
    this.classificationFilter.set('ALL');
    this.searched.set(null);
    const system = this.system;
    const categories = [...ALL_PUBLISHED_CATEGORIES];
    const filters: SearchFilters = {};
    try {
      // Full reverse engine: registered correspondences and combinations computed by the engine.
      const result = await firstValueFrom(this.api.search(value, system));
      if (this.destroyRef.destroyed) return;
      const remaining = result.headers.get('X-Reverse-Search-Remaining');
      if (remaining !== null) this.remaining.set(Number(remaining));
      this.results.set(result.body?.published ?? []);
      this.generated.set(result.body?.results ?? []);
      this.searched.set({value, system, categories, filters});
      this.openResults();
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 429) this.remaining.set(0);
      else this.errorMessage.set('La recherche est indisponible. Veuillez réessayer.');
    } finally {
      this.loading.set(false);
    }
  }

  /** Ouvre la page des résultats, en haut, avec le focus sur son titre. */
  private openResults(): void {
    if (!this.resultsOpen()) {
      try { history.pushState({adadResults: true}, ''); this.historyPushed = true; } catch { this.historyPushed = false; }
    }
    this.resultsOpen.set(true);
    afterNextRender(() => {
      const panel = this.resultsPanel()?.nativeElement;
      panel?.focus({preventScroll: true});
      panel?.closest('main')?.scrollIntoView?.({block: 'start'});
    }, {injector: this.injector});
  }

  /** Retour à la saisie : le nombre et le système restent remplis pour une nouvelle recherche. */
  closeResults(): void {
    if (!this.resultsOpen()) return;
    this.resultsOpen.set(false);
    this.copyMessage.set('');
    this.mode.set(this.returnMode);
    this.returnMode = 'single';
    if (this.historyPushed) { this.historyPushed = false; history.back(); }
    afterNextRender(() => document.querySelector('main.reverse-search')?.scrollIntoView?.({block: 'start'}), {injector: this.injector});
  }

  setClassificationFilter(filter: ClassificationFilter): void {
    this.classificationFilter.set(filter);
    this.activeIndex.set(0);
  }

  classificationLabel(classification: Classification): string { return this.i18n.t(CLASSIFICATION_LABELS[classification].one); }
  filterName(filter: ClassificationFilter): string {
    return this.i18n.t(filter === 'ALL' ? 'Tous' : CLASSIFICATION_LABELS[filter].many);
  }
  filterCount(filter: ClassificationFilter): number {
    return filter === 'ALL' ? this.items().length : this.counts()[filter] ?? 0;
  }

  isSensitive(result: EngineResult): boolean {
    return !!result.known?.sensitive || result.components.some(part => part.sensitive);
  }

  itemNeedsWarning(item: ResultItem): boolean {
    if (item.published) return this.needsWarning(item.published);
    const result = item.generated!;
    return result.type !== 'EXACT' || SACRED.includes(result.known?.category ?? '')
      || result.components.some(part => SACRED.includes(part.category));
  }

  reportGenerated(result: EngineResult): void {
    if (!result.known) return;
    this.report.emit({category: 'RESULT_REPORT', subject: this.i18n.t('Erreur sur un Istikhradj de {0}', [result.value]),
      context: {kind: 'CALCULATION', observedValue: result.value, system: this.searched()?.system, text: result.known.original}});
  }

  private generatedText(result: EngineResult): string {
    const steps = result.components.map(part => `${part.text} : ${part.unitValue} × ${part.multiplier} = ${part.unitValue * part.multiplier}`);
    return [`${result.value} = ${result.expression}`, this.i18n.calculation(result.calculation), ...steps, this.classificationLabel(result.classification),
        this.i18n.t('Système : {0}', [this.i18n.t(this.searched()?.system ?? '')]),
        result.known?.sourceReference ? `${this.i18n.t('Source')} : ${result.known.sourceReference}` : '',
        this.i18n.t('Une égalité numérique ne constitue pas une recommandation de pratique.')].filter(Boolean).join('\n');
  }

  async copyGenerated(result: EngineResult): Promise<void> {
    await this.writeClipboard(this.generatedText(result));
  }

  /** Partage natif d'une fiche calculée (CDC §61) : même contenu que « Copier la fiche ». */
  async shareGenerated(result: EngineResult): Promise<void> {
    await this.shareText(`${result.value} = ${result.expression}`, this.generatedText(result));
  }

  private async shareText(title: string, text: string): Promise<void> {
    const outcome = await this.sharing.share(title, `${text}\n\n${this.i18n.t('Partagé depuis Adad Kamila')}`);
    this.copyMessage.set(outcome === 'copied' ? 'Partage indisponible sur cet appareil : la fiche a été copiée.'
      : outcome === 'failed' ? 'Impossible de partager la fiche.' : '');
  }

  private async writeClipboard(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copyMessage.set('Résultat copié.');
    } catch {
      this.copyMessage.set('Impossible de copier le résultat.');
    }
  }

  onTrackScroll(): void {
    cancelAnimationFrame(this.scrollFrame);
    this.scrollFrame = requestAnimationFrame(() => {
      const track = this.track()?.nativeElement;
      if (!track) return;
      const box = track.getBoundingClientRect();
      const center = box.left + box.width / 2;
      let best = 0, distance = Infinity;
      Array.from(track.children).forEach((card, index) => {
        const rect = card.getBoundingClientRect();
        const gap = Math.abs(rect.left + rect.width / 2 - center);
        if (gap < distance) { distance = gap; best = index; }
      });
      this.activeIndex.set(best);
    });
  }

  goTo(index: number): void {
    const track = this.track()?.nativeElement;
    const card = track?.children.item(index) as HTMLElement | null;
    if (!track || !card) return;
    const box = track.getBoundingClientRect();
    const rect = card.getBoundingClientRect();
    // Delta géométrique : fonctionne aussi en RTL, où scrollLeft est négatif.
    track.scrollBy({left: rect.left + rect.width / 2 - (box.left + box.width / 2),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    this.activeIndex.set(index);
  }

  categoryLabel(category: PublishedCategory | string): string {
    return this.i18n.t(this.categoryLabels.find(item => item.value === category)?.label ?? 'Istikhradj');
  }

  /** Catégorie Coran uniquement : « Sourate 2 · verset 255 » pour chaque verset distinct de la fiche. */
  quranReferences(result: PublishedCorrespondence): string[] {
    if (result.category !== 'QURAN') return [];
    const labels = (result.payload.traceability?.entries ?? []).flatMap(entry => {
      const q = entry.quran;
      if (!q?.surah || !q.from) return [];
      const [surah, from, to] = [q.surah, q.from, q.to].map(n => this.i18n.number(n));
      return [!q.to || q.to === q.from ? this.i18n.t('Sourate {0} · verset {1}', [surah, from]) : this.i18n.t('Sourate {0} · versets {1} à {2}', [surah, from, to])];
    });
    return [...new Set(labels)];
  }

  needsWarning(result: PublishedCorrespondence): boolean {
    return ['ALLAH_NAMES', 'PROPHET_NAMES', 'SALAWAT', 'TALSAM', 'COMBINATIONS'].includes(result.category);
  }

  private publishedText(result: PublishedCorrespondence): string {
    return [`${result.value} = ${result.payload.original}`, this.i18n.calculation(result.payload.calculation), this.classificationLabel(publishedClassification(result)),
        this.i18n.t('Système : {0}', [this.i18n.t(this.searched()?.system ?? '')]),
        ...(result.payload.components ?? []).map(part => `${part.text} : ${part.unitValue} × ${part.multiplier}`),
        ...this.quranReferences(result),
        ...(result.payload.traceability?.entries ?? []).map(entry => [entry.original, entry.warning ?? ''].filter(Boolean).join('\n')),
        this.needsWarning(result) ? this.i18n.t('Une égalité numérique ne constitue pas une recommandation de pratique.') : ''].filter(Boolean).join('\n');
  }

  async copyResult(result: PublishedCorrespondence): Promise<void> {
    await this.writeClipboard(this.publishedText(result));
  }

  /** Partage natif d'une fiche publiée (CDC §61) : même contenu que « Copier la fiche ». */
  async shareResult(result: PublishedCorrespondence): Promise<void> {
    await this.shareText(`${result.value} = ${result.payload.original}`, this.publishedText(result));
  }
}
