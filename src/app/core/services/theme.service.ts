import {DOCUMENT} from '@angular/common';
import {Injectable, computed, effect, inject, signal} from '@angular/core';

export type ThemePreference = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'adad-theme';

/**
 * Thème de l'application. Par défaut : clair, quel que soit le réglage du système.
 * L'attribut data-theme est aussi posé par un script en ligne dans index.html,
 * avant le chargement d'Angular, pour éviter un flash sombre au démarrage.
 */
@Injectable({providedIn: 'root'})
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  readonly preference = signal<ThemePreference>(this.stored());
  private readonly systemDark = signal(this.media?.matches ?? false);
  /** Thème réellement affiché, en tenant compte du réglage « système ». */
  readonly isDark = computed(() => this.preference() === 'dark' || (this.preference() === 'system' && this.systemDark()));

  /** Bascule rapide clair ↔ sombre (quitte le mode « système »). */
  toggle(): void { this.preference.set(this.isDark() ? 'light' : 'dark'); }

  constructor() {
    this.media?.addEventListener?.('change', event => this.systemDark.set(event.matches));
    effect(() => {
      const preference = this.preference();
      const dark = this.isDark();
      const root = this.document.documentElement;
      root.dataset['theme'] = dark ? 'dark' : 'light';
      root.style.colorScheme = dark ? 'dark' : 'light';
      this.document.querySelectorAll('meta[name="theme-color"]').forEach(meta => meta.setAttribute('content', dark ? '#0f1013' : '#f6f5f1'));
      try { localStorage.setItem(STORAGE_KEY, preference); } catch { /* Storage may be disabled. */ }
    });
  }

  private stored(): ThemePreference {
    try { const value = localStorage.getItem(STORAGE_KEY); if (value === 'dark' || value === 'system') return value; } catch { /* Default. */ }
    return 'light';
  }
}
