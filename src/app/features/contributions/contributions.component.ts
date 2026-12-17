import {LocalizedValidationDirective} from './../../core/i18n/localized-validation.directive';
import {DictationButtonComponent} from '../../shared/components/dictation-button/dictation-button.component';
import {inject as languageInject} from '@angular/core';
import {LanguageService} from './../../core/services/language.service';
import {TranslatePipe, TranslateErrorPipe, LocalizedDatePipe} from './../../core/i18n/translation-pipes';
import {ChangeDetectionStrategy, Component, ElementRef, Injector, Input, OnDestroy, afterNextRender, effect, inject, input, signal, untracked} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {HttpErrorResponse} from '@angular/common/http';
import {IonButton, IonSpinner} from '@ionic/angular';
import {firstValueFrom} from 'rxjs';
import {AuthService} from '../../core/services/auth.service';
import {ReputationCardComponent} from './reputation-card.component';
import {Contribution, ContributionContent, ContributionDetails, ContributionsApi, contributionStatuses, contributionTypes} from '../../core/services/contributions.api';

const empty = (): ContributionContent => ({declaredValue: 1, text: '', type: 'TALSAM', system: 'maghrebin',
  sourceReference: '', comment: '', surahNumber: null, ayahFrom: null, ayahTo: null});

@Component({
  selector: 'app-contributions', standalone: true, imports: [DictationButtonComponent, ReputationCardComponent, LocalizedValidationDirective, TranslatePipe, TranslateErrorPipe, LocalizedDatePipe, FormsModule, IonButton, IonSpinner],
  templateUrl: './contributions.component.html', styleUrl: './contributions.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ContributionsComponent implements OnDestroy {
  readonly initialId = input<string | null>(null);
  readonly i18n = languageInject(LanguageService);
  @Input() defaultSystem: 'maghrebin' | 'oriental' = 'maghrebin';
  readonly auth = inject(AuthService);
  private readonly api = inject(ContributionsApi);
  readonly statuses = contributionStatuses;
  readonly types = contributionTypes;
  readonly typeOptions = Object.entries(contributionTypes);
  readonly items = signal<Contribution[]>([]);
  readonly nextPage = signal<number | null>(null);
  readonly selected = signal<ContributionDetails | null>(null);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  readonly editing = signal<Contribution | null>(null);
  readonly formVisible = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  draft = empty();
  /** Texte arabe dicté, ajouté à la fin du texte de la contribution. */
  appendDictated(text: string): void {
    const current = this.draft.text ?? '';
    this.draft = {...this.draft, text: (current && !/\s$/.test(current) ? `${current} ${text}` : current + text).slice(0, 4000)};
  }
  file: File | null = null;
  removeProof = false;
  private generation = 0;

  constructor() {
    effect(() => { const id = this.initialId(), owner = this.auth.userId(); if (id && owner) untracked(() => { queueMicrotask(() => { void this.openById(id, owner); }); }); });
    effect(() => {
      const connected = this.auth.authenticated();
      this.auth.userId();
      untracked(() => {
        this.generation++;
        this.items.set([]); this.selected.set(null); this.editing.set(null); this.formVisible.set(false);
        this.nextPage.set(null); this.busy.set(false); this.error.set(''); this.notice.set('');
        this.draft = empty(); this.file = null; this.removeProof = false;
        if (connected) void this.load();
      });
    });
  }
  private current(generation: number, owner: string) {
    return generation === this.generation && this.auth.authenticated() && owner === this.auth.userId();
  }
  private message(error: unknown) {
    return error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
      ? error.error.message : 'Opération impossible. Veuillez réessayer.';
  }
  async load(more = false): Promise<void> {
    if (this.busy() || !this.auth.authenticated()) return;
    const page = more ? this.nextPage() : 0;
    if (page === null) return;
    const generation = this.generation, owner = this.auth.userId();
    this.busy.set(true); this.error.set('');
    try {
      const response = await firstValueFrom(this.api.list(page));
      if (!this.current(generation, owner)) return;
      this.items.update(items => more ? [...items, ...response.items] : response.items);
      this.nextPage.set(response.nextPage);
    } catch (error) { if (this.current(generation, owner)) this.error.set(this.message(error)); }
    finally { if (this.current(generation, owner)) this.busy.set(false); }
  }
  newContribution(): void {
    if (this.busy()) return;
    this.draft = empty(); this.file = null; this.removeProof = false;
    this.draft.system = this.defaultSystem;
    this.editing.set(null); this.selected.set(null); this.error.set(''); this.notice.set(''); this.formVisible.set(true);
    this.showForm();
  }
  edit(entry: Contribution): void {
    if (this.busy()) return;
    this.draft = {...entry.content}; this.file = null; this.removeProof = false;
    this.editing.set(entry); this.formVisible.set(true); this.error.set(''); this.notice.set('');
    this.showForm();
  }
  /** Le formulaire s'affiche plus bas : on y descend directement. */
  private showForm(): void {
    afterNextRender(() => {
      const form = this.host.nativeElement.querySelector('form.card');
      form?.scrollIntoView?.({behavior: 'smooth', block: 'start'});
    }, {injector: this.injector});
  }
  chooseFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    if (file && file.size > 2097152) {
      this.error.set('Le justificatif doit faire au maximum 2 Mo.'); input.value = ''; this.file = null; return;
    }
    this.error.set(''); this.file = file;
  }
  async save(): Promise<void> {
    if (this.busy() || !this.auth.authenticated()) return;
    if (!Number.isSafeInteger(this.draft.declaredValue) || this.draft.declaredValue <= 0) {
      this.error.set('Saisissez un nombre entier positif.'); return;
    }
    const generation = this.generation, owner = this.auth.userId();
    const content = {...this.draft};
    if (content.type === 'QURAN') content.ayahTo = content.ayahFrom;
    if (content.type !== 'QURAN') { content.surahNumber = null; content.ayahFrom = null; content.ayahTo = null; }
    this.busy.set(true); this.error.set(''); this.notice.set('');
    try {
      const editing = this.editing();
      const response = await firstValueFrom(editing ? this.api.revise(editing, content, this.file, this.removeProof) : this.api.submit(content, this.file));
      if (!this.current(generation, owner)) return;
      this.items.update(items => [response.entry, ...items.filter(item => item.id !== response.entry.id)]);
      this.selected.set(response); this.formVisible.set(false); this.editing.set(null); this.file = null;
      this.notice.set('Votre contribution a été envoyée. Elle sera examinée avant toute publication.');
    } catch (error) { if (this.current(generation, owner)) this.error.set(this.message(error)); }
    finally { if (this.current(generation, owner)) this.busy.set(false); }
  }
  private async openById(id: string, owner: string) {
    const generation = this.generation;
    try { const detail = await firstValueFrom(this.api.get(id)); if (this.current(generation, owner)) { this.selected.set(detail); this.formVisible.set(false); } }
    catch { if (this.current(generation, owner)) this.error.set('Contribution introuvable.'); }
  }
  async open(entry: Contribution): Promise<void> {
    if (this.busy()) return;
    const generation = this.generation, owner = this.auth.userId();
    this.busy.set(true); this.error.set(''); this.formVisible.set(false);
    try {
      const detail = await firstValueFrom(this.api.get(entry.id));
      if (this.current(generation, owner)) this.selected.set(detail);
    } catch (error) { if (this.current(generation, owner)) this.error.set(this.message(error)); }
    finally { if (this.current(generation, owner)) this.busy.set(false); }
  }
  async download(entry: Contribution): Promise<void> {
    if (this.busy() || !entry.proofName) return;
    const generation = this.generation, owner = this.auth.userId();
    this.busy.set(true); this.error.set('');
    try {
      const blob = await firstValueFrom(this.api.proof(entry.id));
      if (!this.current(generation, owner)) return;
      const url = URL.createObjectURL(blob), anchor = document.createElement('a');
      anchor.href = url; anchor.download = entry.proofName; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { if (this.current(generation, owner)) this.error.set(this.message(error)); }
    finally { if (this.current(generation, owner)) this.busy.set(false); }
  }
  ngOnDestroy(): void { this.generation++; }
}
