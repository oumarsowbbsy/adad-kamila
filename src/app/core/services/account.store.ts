import {Injectable, OnDestroy, effect, inject, signal, untracked} from '@angular/core';
import {firstValueFrom} from 'rxjs';
import {AuthService} from './auth.service';
import {AccountApi, AccountPreferences, DeletionState} from './account.api';
import {LanguageService} from './language.service';

@Injectable({providedIn: 'root'})
export class AccountStore implements OnDestroy {
  readonly api = inject(AccountApi);
  private readonly auth = inject(AuthService);
  readonly i18n = inject(LanguageService);
  readonly preferences = signal<AccountPreferences | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly deletion = signal<DeletionState>('NONE');
  private generation = 0;
  private timer?: ReturnType<typeof setTimeout>;
  constructor() {
    effect(() => {
      const owner = this.auth.userId(); const connected = this.auth.authenticated();
      untracked(() => {
        ++this.generation; clearTimeout(this.timer); this.preferences.set(null);
        this.loading.set(false); this.error.set(''); this.deletion.set('NONE');
        if (connected && owner) void this.load();
      });
    });
  }
  current(owner: string): boolean { return this.auth.authenticated() && this.auth.userId() === owner; }
  async load(): Promise<void> {
    if (!this.auth.authenticated() || this.loading()) return;
    const owner = this.auth.userId(), generation = this.generation;
    this.loading.set(true); this.error.set('');
    try {
      const deletion = await firstValueFrom(this.api.deletion());
      if (generation !== this.generation || !this.current(owner)) return;
      this.deletion.set(deletion.status);
      if (deletion.status !== 'NONE') { this.watchDeletion(); return; }
      const preferences = await firstValueFrom(this.api.get());
      if (generation === this.generation && this.current(owner)) await this.accept(preferences, owner);
    } catch {
      if (generation === this.generation && this.current(owner)) this.error.set('Impossible de charger les paramètres du compte.');
    } finally { if (generation === this.generation && this.current(owner)) this.loading.set(false); }
  }
  async accept(preferences: AccountPreferences, owner: string): Promise<void> {
    if (!this.current(owner)) return;
    this.preferences.set(preferences); this.i18n.language.set(preferences.language);
  }
  watchDeletion(): void {
    clearTimeout(this.timer); this.preferences.set(null);
    if (this.deletion() === 'COMPLETED') { this.auth.finishAccountDeletion(); return; }
    const owner = this.auth.userId(), generation = this.generation;
    this.timer = setTimeout(async () => {
      if (!this.current(owner) || generation !== this.generation) return;
      try {
        const result = await firstValueFrom(this.api.deletion());
        if (!this.current(owner) || generation !== this.generation) return;
        this.deletion.set(result.status);
      } catch { /* Keep the pending message; the server retries independently. */ }
      if (this.current(owner) && generation === this.generation) this.watchDeletion();
    }, 5000);
  }
  ngOnDestroy(): void { this.generation++; clearTimeout(this.timer); }
}
