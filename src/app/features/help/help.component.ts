import {LocalizedValidationDirective} from './../../core/i18n/localized-validation.directive';
import {inject as languageInject} from '@angular/core';
import {LanguageService} from './../../core/services/language.service';
import {TranslatePipe, TranslateErrorPipe, LocalizedDatePipe} from './../../core/i18n/translation-pipes';
import {ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, input, signal, untracked} from '@angular/core';
import {LEGAL_DOCUMENTS, LEGAL_VERSION, legalUrl} from '../../core/legal';
import {FormsModule} from '@angular/forms';
import {HttpErrorResponse} from '@angular/common/http';
import {IonButton, IonSpinner} from '@ionic/angular';
import {firstValueFrom} from 'rxjs';
import {AuthService} from '../../core/services/auth.service';
import {ContactCardComponent} from '../../shared/components/contact-card/contact-card.component';
import {ReportContext, SupportApi, SupportCategory, SupportDetails, SupportPrefill, SupportReason, SupportTicket,
  supportCategories, supportReasons, supportStatuses} from '../../core/services/support.api';

@Component({selector: 'app-help', standalone: true, imports: [ContactCardComponent, LocalizedValidationDirective, TranslatePipe, TranslateErrorPipe, LocalizedDatePipe, FormsModule, IonButton, IonSpinner],
  templateUrl: './help.component.html', styleUrl: './help.component.scss', changeDetection: ChangeDetectionStrategy.OnPush})
export class HelpComponent implements OnDestroy {
  readonly initialId = input<string | null>(null);
  readonly i18n = languageInject(LanguageService);
  readonly prefill = input<SupportPrefill | null>(null);
  readonly auth = inject(AuthService);
  private readonly api = inject(SupportApi);
  readonly categories = supportCategories;
  readonly statuses = supportStatuses;
  readonly reasons = supportReasons;
  readonly categoryOptions = Object.entries(supportCategories).filter(([key]) => key !== 'RESULT_REPORT');
  readonly reasonOptions = Object.entries(supportReasons);
  readonly items = signal<SupportTicket[]>([]);
  readonly nextPage = signal<number | null>(null);
  readonly selected = signal<SupportDetails | null>(null);
  readonly context = signal<ReportContext | null>(null);
  readonly formVisible = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  category: SupportCategory = 'QUESTION';
  reason: SupportReason | '' = '';
  subject = ''; message = ''; response = '';
  private generation = 0;
  readonly legalDocuments = LEGAL_DOCUMENTS.map(doc => ({...doc, url: legalUrl(doc.id)}));
  readonly legalUpdated = computed(() => this.i18n.longDate(`${LEGAL_VERSION}T12:00:00Z`));
  readonly faq = [
    ['Comment calculer un texte ?', 'Ouvrez Calculer, saisissez le texte arabe et choisissez Maghrébin ou Oriental. Lancez le calcul puis ouvrez les détails pour vérifier le texte normalisé et la version de l’alphabet.'],
    ['Comment trouver un Istikhradj ?', 'Dans Istikhradj, saisissez un nombre et choisissez le système. Le moteur recherche les noms, mots, expressions, versets et combinaisons ayant cette valeur, puis les classe par type. Chaque calcul est détaillé pour que vous puissiez le vérifier.'],
    ['Pourquoi deux systèmes donnent-ils des valeurs différentes ?', 'Les deux systèmes donnent la même valeur à 22 lettres sur 28. Six lettres changent (maghrébin / oriental) : ص 60 / 90 · ض 90 / 800 · س 300 / 60 · ظ 800 / 900 · غ 900 / 1000 · ش 1000 / 300. Un texte qui contient l’une de ces lettres n’a donc pas la même valeur : سلام vaut 371 en maghrébin et 131 en oriental. Comparez toujours des résultats calculés avec le même système.'],
    ['Comment vérifier mon email ?', 'Après la création du compte, ouvrez le lien reçu par email, puis choisissez votre mot de passe. Consultez les courriers indésirables et utilisez le lien de renvoi proposé sur la page de vérification si nécessaire.'],
    ['J’ai oublié mon mot de passe', 'Ouvrez Se connecter puis Mot de passe oublié. Suivez les instructions envoyées à l’adresse de votre compte.'],
    ['Pourquoi la recherche inverse est-elle limitée ?', 'La recherche inverse propose quelques essais gratuits, puis elle est réservée aux abonnés Premium. Sans compte, les essais sont comptés sur votre connexion Internet. Abonnez-vous depuis Mon compte. Le calcul direct reste accessible sans compte.'],
    ['Comment retrouver ou proposer un Istikhradj ?', 'Historique retrouve vos recherches et calculs lorsque vous êtes connecté. Dans Contribuer, proposez un texte avec sa source ; vous pourrez suivre son examen et les demandes de correction.'],
    ['Comment signaler une erreur ?', 'Sur un résultat de calcul ou de recherche, choisissez Signaler une erreur. Sélectionnez le motif et décrivez ce que vous avez constaté. Les réponses du support apparaîtront dans Mes demandes.']
  ];

  constructor() {
    effect(() => { const id = this.initialId(), owner = this.auth.userId(); if (id && owner) untracked(() => { queueMicrotask(() => { void this.openById(id, owner); }); }); });
    effect(() => {
      const connected = this.auth.authenticated(); this.auth.userId();
      untracked(() => {
        this.generation++; this.items.set([]); this.selected.set(null); this.nextPage.set(null);
        this.busy.set(false); this.error.set(''); this.notice.set(''); this.reset();
        if (connected) void this.load();
      });
    });
    effect(() => {
      const prefill = this.prefill();
      if (prefill) untracked(() => { this.reset(); this.category = prefill.category; this.subject = prefill.subject; this.context.set(prefill.context); this.formVisible.set(true); });
    });
  }
  private reset() {
    this.category = 'QUESTION'; this.reason = ''; this.subject = ''; this.message = ''; this.response = '';
    this.context.set(null); this.formVisible.set(false);
  }
  private current(generation: number, owner: string) { return generation === this.generation && this.auth.authenticated() && this.auth.userId() === owner; }
  private failure(error: unknown) { return error instanceof HttpErrorResponse && typeof error.error?.message === 'string' ? error.error.message : 'Impossible de traiter la demande. Réessayez plus tard.'; }
  newRequest() { if (!this.busy()) { this.reset(); this.selected.set(null); this.error.set(''); this.notice.set(''); this.formVisible.set(true); } }
  removeContext() { this.context.set(null); this.category = 'CORRECTION'; this.reason = ''; }
  async load(more = false): Promise<void> {
    if (this.busy() || !this.auth.authenticated()) return;
    const page = more ? this.nextPage() : 0; if (page === null) return;
    const selectedId = more ? null : this.selected()?.ticket.id;
    const generation = this.generation, owner = this.auth.userId(); this.busy.set(true); this.error.set('');
    try {
      const result = await firstValueFrom(this.api.list(page));
      if (!this.current(generation, owner)) return;
      this.items.update(items => more ? [...new Map([...items, ...result.items].map(item => [item.id, item])).values()] : result.items);
      this.nextPage.set(result.nextPage);
      if (selectedId) {
        const detail = await firstValueFrom(this.api.get(selectedId));
        if (this.current(generation, owner)) this.selected.set(detail);
      }
    } catch (error) { if (this.current(generation, owner)) this.error.set(this.failure(error)); }
    finally { if (this.current(generation, owner)) this.busy.set(false); }
  }
  private select(detail: SupportDetails) {
    this.selected.set(detail); this.response = '';
    this.items.update(items => [detail.ticket, ...items.filter(item => item.id !== detail.ticket.id)]);
  }
  private async openById(id: string, owner: string) {
    const generation = this.generation;
    try { const detail = await firstValueFrom(this.api.get(id)); if (this.current(generation, owner)) { this.select(detail); this.formVisible.set(false); } }
    catch { if (this.current(generation, owner)) this.error.set('Demande introuvable.'); }
  }
  async open(ticket: SupportTicket): Promise<void> {
    if (this.busy()) return;
    const generation = this.generation, owner = this.auth.userId(); this.busy.set(true); this.error.set(''); this.formVisible.set(false);
    try { const detail = await firstValueFrom(this.api.get(ticket.id)); if (this.current(generation, owner)) this.select(detail); }
    catch (error) { if (this.current(generation, owner)) this.error.set(this.failure(error)); }
    finally { if (this.current(generation, owner)) this.busy.set(false); }
  }
  async send(): Promise<void> {
    if (this.busy() || !this.auth.authenticated()) return;
    const generation = this.generation, owner = this.auth.userId(); this.busy.set(true); this.error.set(''); this.notice.set('');
    try {
      const detail = await firstValueFrom(this.api.create({category: this.category, reason: this.reason || null,
        subject: this.subject, message: this.message, context: this.context()}));
      if (!this.current(generation, owner)) return;
      this.reset(); this.select(detail); this.notice.set('Votre demande a été envoyée. Retrouvez ici son suivi et les réponses du support.');
    } catch (error) { if (this.current(generation, owner)) this.error.set(this.failure(error)); }
    finally { if (this.current(generation, owner)) this.busy.set(false); }
  }
  async reply(): Promise<void> {
    const ticket = this.selected()?.ticket; if (!ticket || this.busy() || !this.auth.authenticated()) return;
    const generation = this.generation, owner = this.auth.userId(); this.busy.set(true); this.error.set('');
    try { const detail = await firstValueFrom(this.api.reply(ticket, this.response)); if (this.current(generation, owner)) this.select(detail); }
    catch (error) { if (this.current(generation, owner)) this.error.set(this.failure(error)); }
    finally { if (this.current(generation, owner)) this.busy.set(false); }
  }
  ngOnDestroy() { this.generation++; }
}
