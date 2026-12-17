import {Component, Input, inject, signal, effect} from '@angular/core';
import {HttpErrorResponse} from '@angular/common/http';
import {firstValueFrom} from 'rxjs';
import {AuthService} from '../../core/services/auth.service';
import {FavoritesApi, FavoriteCreate} from '../../core/services/favorites.api';
import {LanguageService} from '../../core/services/language.service';
import {TranslateErrorPipe} from '../../core/i18n/translation-pipes';

@Component({
  selector: 'app-favorite-button', standalone: true,
  imports: [TranslateErrorPipe],
  template: `<button type="button" [disabled]="busy()" (click)="save()"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9Z"/></svg>{{ i18n.t("Enregistrer en favori") }}</button>
    @if (message()) { <span role="status">{{ message() | translateError }}</span> }`,
  styles: [`:host{display:inline-block;margin-block:6px}button{display:inline-flex;align-items:center;gap:7px;min-height:40px;padding:0 14px;border:1.5px solid color-mix(in srgb,var(--ak-gold) 55%,transparent);border-radius:999px;background:var(--ak-gold-soft);color:var(--ak-gold-strong);font:inherit;font-size:13px;font-weight:700;cursor:pointer;transition:transform .15s}button:active:not(:disabled){transform:scale(.96)}button:disabled{opacity:.55;cursor:default}svg{width:16px;height:16px}span{display:block;margin-top:6px;color:var(--ak-text-2);font-size:12px}`]
})
export class FavoriteButtonComponent {
  private value!: FavoriteCreate;
  @Input({required: true}) set request(value: FavoriteCreate) { this.value = value; this.message.set(''); }
  get request(): FavoriteCreate { return this.value; }
  readonly auth = inject(AuthService);
  readonly i18n = inject(LanguageService);
  private readonly api = inject(FavoritesApi);
  readonly busy = signal(false);
  readonly message = signal('');
  constructor() { effect(() => { this.auth.userId(); this.message.set(''); this.busy.set(false); }); }
  async save(): Promise<void> {
    if (this.busy()) return;
    if (!this.auth.authenticated()) { this.message.set(this.i18n.t("Connectez-vous pour enregistrer des favoris.")); return; }
    const owner = this.auth.userId(), request = this.request; this.busy.set(true); this.message.set('');
    try {
      await firstValueFrom(this.api.save(request));
      if (this.auth.userId() === owner && this.request === request) this.message.set(this.i18n.t("Enregistré dans vos favoris."));
    } catch (error) {
      if (this.auth.userId() === owner && this.request === request) this.message.set(error instanceof HttpErrorResponse ? error.error?.message ?? 'Enregistrement impossible.' : 'Enregistrement impossible.');
    } finally { if (this.auth.userId() === owner) this.busy.set(false); }
  }
}
