import {inject as languageInject} from '@angular/core';
import {LanguageService} from './../../core/services/language.service';
import {TranslatePipe, TranslateErrorPipe, LocalizedDatePipe} from './../../core/i18n/translation-pipes';
import {ChangeDetectionStrategy, Component, OnDestroy, effect, inject, output, signal, untracked} from '@angular/core';
import {IonButton, IonSpinner} from '@ionic/angular';
import {firstValueFrom} from 'rxjs';
import {AuthService} from '../../core/services/auth.service';
import {SearchHistoryApi, SearchHistoryEntry} from '../../core/services/search-history.api';
import {PublishedCategory} from '../reverse-search/reverse-search.api';
import {FavoriteButtonComponent} from '../favorites/favorite-button.component';

@Component({
  selector: 'app-search-history', standalone: true,
  imports: [TranslatePipe, TranslateErrorPipe, LocalizedDatePipe, IonButton, IonSpinner, FavoriteButtonComponent],
  templateUrl: './search-history.component.html',
  styleUrl: './search-history.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SearchHistoryComponent implements OnDestroy {
  readonly i18n = languageInject(LanguageService);
  readonly auth = inject(AuthService);
  private readonly api = inject(SearchHistoryApi);
  readonly resume = output<SearchHistoryEntry>();
  readonly entries = signal<SearchHistoryEntry[]>([]);
  readonly nextCursor = signal<string | null>(null);
  readonly loading = signal(false);
  readonly deleting = signal(false);
  readonly error = signal('');
  readonly confirmClear = signal(false);
  readonly categoryLabels: Record<PublishedCategory, string> = {
    TALSAM: 'Talsam', ALLAH_NAMES: 'Nom d’ALLAH', PROPHET_NAMES: 'Nom du Prophète ﷺ', SALAWAT: 'Salat Alan Naby ﷺ', QURAN: 'Coran', INVOCATIONS: 'Invocations', WORDS: 'Mots', COMBINATIONS: 'Combinaison'
  };
  private generation = 0;

  private isCurrent(generation: number, owner: string): boolean {
    return generation === this.generation && this.auth.authenticated() && this.auth.userId() === owner;
  }

  constructor() {
    effect(() => {
      const connected = this.auth.authenticated();
      this.auth.userId();
      untracked(() => {
        this.generation++;
        this.entries.set([]);
        this.nextCursor.set(null);
        this.loading.set(false);
        this.deleting.set(false);
        this.error.set('');
        this.confirmClear.set(false);
        if (connected) void this.load();
      });
    });
  }

  async load(more = false): Promise<void> {
    if (!this.auth.authenticated() || this.loading() || this.deleting()) return;
    const cursor = more ? this.nextCursor() : null;
    if (more && cursor === null) return;
    const generation = this.generation;
    const owner = this.auth.userId();
    this.loading.set(true);
    this.error.set('');
    try {
      const page = await firstValueFrom(this.api.list(cursor));
      if (!this.isCurrent(generation, owner)) return;
      this.entries.update(entries => more ? [...entries, ...page.items] : page.items);
      this.nextCursor.set(page.nextCursor);
    } catch {
      if (this.isCurrent(generation, owner)) this.error.set('Impossible de charger l’historique. Veuillez réessayer.');
    } finally {
      if (this.isCurrent(generation, owner)) this.loading.set(false);
    }
  }

  async remove(entry: SearchHistoryEntry): Promise<void> {
    if (this.loading() || this.deleting() || !this.auth.authenticated()) return;
    const generation = this.generation;
    const owner = this.auth.userId();
    this.deleting.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.delete(entry.id));
      if (this.isCurrent(generation, owner)) this.entries.update(items => items.filter(item => item.id !== entry.id));
    } catch {
      if (this.isCurrent(generation, owner)) this.error.set('Impossible de supprimer cette entrée.');
    } finally {
      if (this.isCurrent(generation, owner)) this.deleting.set(false);
    }
  }

  async clear(): Promise<void> {
    if (!this.confirmClear() || this.loading() || this.deleting() || !this.auth.authenticated()) return;
    const generation = this.generation;
    const owner = this.auth.userId();
    this.deleting.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.clear());
      if (!this.isCurrent(generation, owner)) return;
      this.entries.set([]);
      this.nextCursor.set(null);
      this.confirmClear.set(false);
    } catch {
      if (this.isCurrent(generation, owner)) this.error.set('Impossible d’effacer l’historique.');
    } finally {
      if (this.isCurrent(generation, owner)) this.deleting.set(false);
    }
  }

  ngOnDestroy(): void { this.generation++; }
}
