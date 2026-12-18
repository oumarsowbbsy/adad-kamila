import {Component, computed, effect, inject, signal} from '@angular/core';
import {NgTemplateOutlet} from '@angular/common';
import {IonPopover} from '@ionic/angular';
import {firstValueFrom} from 'rxjs';
import {AuthService} from '../../../core/services/auth.service';
import {AccountStore} from '../../../core/services/account.store';
import type {Language} from '../../../core/services/account.api';

interface LanguageOption { code: Language; label: string; }

/**
 * Drapeau de la langue courante dans l'en-tête ; un appui ouvre la liste des langues.
 * Connecté, le choix est aussi enregistré dans le compte, comme depuis les paramètres.
 */
@Component({selector: 'app-language-switcher', standalone: true, imports: [IonPopover, NgTemplateOutlet], template: `
  <button type="button" class="language-button" [attr.aria-label]="account.i18n.t('Langue') + ' : ' + current().label"
          aria-haspopup="menu" [attr.aria-expanded]="visible()" (click)="show($event)">
    <ng-container *ngTemplateOutlet="flag; context: {$implicit: current().code}"></ng-container>
  </button>
  <ion-popover [isOpen]="visible()" [event]="anchor" (didDismiss)="visible.set(false)">
    <ng-template>
      <ul class="language-menu" role="menu" [attr.aria-label]="account.i18n.t('Langue')">
        @for (option of options; track option.code) {
          <li role="none">
            <button type="button" role="menuitemradio" [attr.aria-checked]="option.code === current().code"
                    [attr.lang]="option.code" [class.selected]="option.code === current().code" (click)="choose(option.code)">
              <ng-container *ngTemplateOutlet="flag; context: {$implicit: option.code}"></ng-container>
              <span class="label">{{ option.label }}</span>
              @if (option.code === current().code) {
                <svg class="check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>
              }
            </button>
          </li>
        }
      </ul>
    </ng-template>
  </ion-popover>

  <ng-template #flag let-code>
    <span class="flag" aria-hidden="true">
      @switch (code) {
        @case ('fr') {
          <svg viewBox="0 0 30 20" preserveAspectRatio="xMidYMid slice"><path fill="#002654" d="M0 0h10v20H0z"/><path fill="#fff" d="M10 0h10v20H10z"/><path fill="#CE1126" d="M20 0h10v20H20z"/></svg>
        }
        @case ('en') {
          <svg viewBox="0 0 60 30" preserveAspectRatio="xMidYMid slice"><path fill="#012169" d="M0 0h60v30H0z"/><path stroke="#fff" stroke-width="6" d="m0 0 60 30M60 0 0 30"/><path stroke="#C8102E" stroke-width="2.5" d="m0 0 60 30M60 0 0 30"/><path stroke="#fff" stroke-width="10" d="M30 0v30M0 15h60"/><path stroke="#C8102E" stroke-width="6" d="M30 0v30M0 15h60"/></svg>
        }
        @case ('ar') {
          <!-- Pas de drapeau de pays pour l'arabe : un « ع » doré, neutre. -->
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#1f3a2e"/><circle cx="12" cy="12" r="10.6" fill="none" stroke="#d4b26a" stroke-width="0.8"/><text x="12" y="11.4" fill="#e6c886" font-size="13" font-weight="700" text-anchor="middle" dominant-baseline="middle" font-family="'Noto Naskh Arabic', 'Geeza Pro', 'Damascus', serif">ع</text></svg>
        }
      }
    </span>
  </ng-template>
`, styles: [`
  :host { display: inline-flex; align-items: center; }
  .language-button {
    display: grid; place-items: center; width: 44px; height: 44px; margin-inline-start: 6px;
    border: 1px solid var(--ak-border); border-radius: 13px; background: var(--ak-surface);
    box-shadow: var(--ak-shadow-sm); cursor: pointer; transition: transform .15s;
  }
  .language-button:active { transform: scale(.94); }
  .language-button[aria-expanded="true"] { border-color: var(--ak-gold); }
  .flag { display: block; width: 24px; height: 24px; border-radius: 50%; overflow: hidden; flex: 0 0 auto;
    box-shadow: 0 0 0 1px rgba(0, 0, 0, .12); }
  .flag svg { display: block; width: 100%; height: 100%; }
  .language-menu { list-style: none; margin: 0; padding: 6px; }
  .language-menu button {
    display: flex; align-items: center; gap: 12px; width: 100%; min-height: 48px; padding: 8px 12px;
    border: 0; border-radius: 12px; background: transparent; color: var(--ak-text);
    font: inherit; font-size: 15px; text-align: start; cursor: pointer;
  }
  .language-menu button:active { background: var(--ak-surface-3); }
  .language-menu button.selected { background: var(--ak-surface-3); font-weight: 700; }
  .label { flex: 1; }
  .check { width: 18px; height: 18px; color: var(--ak-gold-strong); }
  ion-popover { --width: 210px; --border-radius: 18px; }
`]})
export class LanguageSwitcherComponent {
  readonly account = inject(AccountStore);
  private readonly auth = inject(AuthService);
  readonly options: readonly LanguageOption[] = [
    {code: 'fr', label: 'Français'}, {code: 'en', label: 'English'}, {code: 'ar', label: 'العربية'}
  ];
  readonly current = computed(() => this.options.find(option => option.code === this.account.i18n.language()) ?? this.options[0]);
  readonly visible = signal(false);
  anchor?: Event;
  private saving = false;

  constructor() { effect(() => { this.auth.userId(); this.visible.set(false); }); }

  show(event: Event): void { this.anchor = event; this.visible.set(true); }

  async choose(code: Language): Promise<void> {
    this.visible.set(false);
    if (code === this.account.i18n.language()) return;
    this.account.i18n.language.set(code);
    const preferences = this.account.preferences();
    if (!this.auth.authenticated() || !preferences || this.saving) return;
    const owner = this.auth.userId();
    this.saving = true;
    try {
      const result = await firstValueFrom(this.account.api.update(code, preferences.defaultSystem, preferences.revision));
      await this.account.accept(result, owner);
    } catch {
      // La langue reste changée sur cet appareil ; le compte garde l'ancienne jusqu'au prochain enregistrement.
    } finally { this.saving = false; }
  }
}
