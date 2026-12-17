import {LocalizedValidationDirective} from './../../core/i18n/localized-validation.directive';
import {TranslateErrorPipe, LocalizedDatePipe} from './../../core/i18n/translation-pipes';
import {Component, OnDestroy, effect, inject, output, signal, untracked} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {HttpErrorResponse} from '@angular/common/http';
import {IonButton, IonSpinner} from '@ionic/angular';
import {firstValueFrom} from 'rxjs';
import {AuthService} from '../../core/services/auth.service';
import {FavoritesApi, Favorite} from '../../core/services/favorites.api';
import {AccountStore} from '../../core/services/account.store';
import {AbjadSystem} from '../../core/models/calculation.models';

@Component({selector: 'app-favorites', standalone: true, imports: [LocalizedValidationDirective, TranslateErrorPipe, LocalizedDatePipe, FormsModule, IonButton, IonSpinner],
  templateUrl: './favorites.component.html', styleUrl: './favorites.component.scss'})
export class FavoritesComponent implements OnDestroy {
  readonly auth = inject(AuthService);
  readonly account = inject(AccountStore);
  readonly i18n = this.account.i18n;
  private readonly api = inject(FavoritesApi);
  readonly resume = output<Favorite>();
  readonly entries = signal<Favorite[]>([]);
  readonly nextPage = signal<number | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  kind: 'NUMBER' | 'TEXT' = 'NUMBER';
  title = ''; value: number | null = null; text = ''; system: AbjadSystem = 'maghrebin';
  private generation = 0;
  constructor() {
    effect(() => {
      const owner = this.auth.userId(), connected = this.auth.authenticated();
      untracked(() => { ++this.generation; this.entries.set([]); this.nextPage.set(null); this.busy.set(false); this.error.set('');
        this.title = ''; this.text = ''; this.value = null;
        if (connected && owner) void this.load(); });
    });
    effect(() => { this.system = this.account.preferences()?.defaultSystem ?? 'maghrebin'; });
  }
  label(entry: Favorite): string {
    const labels = {NUMBER: 'Nombre', TEXT: 'Texte', CALCULATION: 'Calcul', RESULT: 'Résultat', SEARCH: 'Recherche'};
    return this.i18n.t(labels[entry.kind]);
  }
  private current(owner: string, generation: number): boolean { return generation === this.generation && this.account.current(owner); }
  async load(more = false): Promise<void> {
    if (!this.auth.authenticated() || this.busy()) return;
    const page = more ? this.nextPage() : 0; if (page === null) return;
    const owner = this.auth.userId(), generation = this.generation; this.busy.set(true); this.error.set('');
    try {
      const result = await firstValueFrom(this.api.list(page));
      if (this.current(owner, generation)) { this.entries.update(previous => more ? [...previous, ...result.items] : result.items); this.nextPage.set(result.nextPage); }
    } catch { if (this.current(owner, generation)) this.error.set('Impossible de charger les favoris.'); }
    finally { if (this.current(owner, generation)) this.busy.set(false); }
  }
  async add(): Promise<void> {
    if (this.busy() || !this.auth.authenticated()) return;
    const owner = this.auth.userId(), generation = this.generation;
    this.busy.set(true); this.error.set('');
    try {
      await firstValueFrom(this.api.save({kind: this.kind, title: this.title, value: this.value ?? undefined, text: this.text, system: this.system}));
      if (this.current(owner, generation)) { this.value = null; this.text = ''; this.title = ''; this.busy.set(false); await this.load(); }
    } catch (e) { if (this.current(owner, generation)) this.error.set(e instanceof HttpErrorResponse ? e.error?.message ?? 'Enregistrement impossible.' : 'Enregistrement impossible.'); }
    finally { if (this.current(owner, generation)) this.busy.set(false); }
  }
  async remove(entry: Favorite): Promise<void> {
    if (this.busy()) return;
    const owner = this.auth.userId(), generation = this.generation; this.busy.set(true); this.error.set('');
    try {
      await firstValueFrom(this.api.remove(entry.id));
      if (this.current(owner, generation)) { this.busy.set(false); await this.load(); }
    } catch { if (this.current(owner, generation)) this.error.set('Suppression impossible.'); }
    finally { if (this.current(owner, generation)) this.busy.set(false); }
  }
  ngOnDestroy(): void { ++this.generation; }
}
