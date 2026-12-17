import {DOCUMENT} from '@angular/common';
import {Injectable, effect, inject, signal} from '@angular/core';
import type {Language} from './account.api';
import {catalog} from '../i18n/catalog';

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

@Injectable({providedIn: 'root'})
export class LanguageService {
  readonly language = signal<Language>(this.stored());
  private readonly document = inject(DOCUMENT);
  private readonly numbers = new Map<string, Intl.NumberFormat>();
  private readonly dates = new Map<string, Intl.DateTimeFormat>();
  private readonly sourceMessages = new Map(Object.entries(catalog).flatMap(([key, value]) => [[value.en, key], [value.ar, key]] as [string, string][]));
  constructor() {
    effect(() => {
      const language = this.language();
      this.document.documentElement.lang = language;
      this.document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
      this.document.title = this.t('Adad Kamila — Calcul');
      try { localStorage.setItem('adad-language', language); } catch { /* Storage may be disabled. */ }
    });
  }
  t(key: string, parameters: readonly unknown[] = []): string {
    key = this.sourceMessages.get(key) ?? key;
    const language = this.language();
    const message = language === 'fr' ? key : catalog[key]?.[language] ?? key;
    return message.replace(/\{(\d+)\}/g, (placeholder, index: string) => {
      const value = parameters[Number(index)];
      return value === undefined || value === null ? placeholder : typeof value === 'number' ? this.number(value) : String(value);
    });
  }
  error(message: string): string {
    if (!message) return '';
    message = this.sourceMessages.get(message) ?? message;
    if (catalog[message]) return this.t(message);
    const calculation = /^Le calcul a échoué \(HTTP (\d+)\)\.$/.exec(message);
    if (calculation) return this.t('Le calcul a échoué (HTTP {0}).', [calculation[1]]);
    // Unknown technical errors must not leak an untranslated server response or HTML.
    return this.language() === 'fr' ? message : this.t('Opération impossible. Veuillez réessayer.');
  }
  number(value: number | null | undefined): string {
    if (value === null || value === undefined) return '—';
    const locale = this.locale();
    if (!this.numbers.has(locale)) this.numbers.set(locale, new Intl.NumberFormat(locale, {maximumFractionDigits: 0}));
    return this.numbers.get(locale)!.format(value);
  }
  /** Chiffres d'un texte libre (formule « 66 × 2 + 4 », rang…) : arabes-indiens en arabe, inchangés sinon. */
  digits(value: string | number | null | undefined): string {
    const text = value === null || value === undefined ? '' : String(value);
    return this.language() === 'ar' ? text.replace(/[0-9]/g, d => ARABIC_DIGITS[Number(d)]) : text;
  }
  /** Calcul rédigé en français par le serveur (« 644 = valeur Abjad d’un contenu sensible »), dans la langue de l'application. */
  calculation(value: string | null | undefined): string {
    const text = value ?? '';
    const sensitive = /^(\d+) = valeur Abjad d['’]un contenu sensible$/.exec(text);
    if (sensitive) return this.digits(this.t('{0} = valeur Abjad d’un contenu sensible', [sensitive[1]]));
    const known = /^(\d+) = valeur Abjad de « ([\s\S]*) »$/.exec(text);
    if (known) return this.digits(this.t('{0} = valeur Abjad de « {1} »', [known[1], known[2]]));
    if (/^Calcul d['’]un contenu sensible$/.test(text)) return this.t('Calcul d’un contenu sensible');
    return this.digits(text);
  }
  date(value: string | null | undefined): string {
    if (!value) return '';
    const date = new Date(value); if (Number.isNaN(date.valueOf())) return '';
    const locale = this.locale();
    if (!this.dates.has(locale)) this.dates.set(locale, new Intl.DateTimeFormat(locale, {dateStyle: 'medium', timeStyle: 'short'}));
    return this.dates.get(locale)!.format(date);
  }
  /** Date seule, en toutes lettres (« 24 décembre 2026 », « ٢٤ ديسمبر ٢٠٢٦ »). */
  longDate(value: string | Date): string {
    return new Intl.DateTimeFormat(this.locale(), {dateStyle: 'long'}).format(new Date(value));
  }
  /**
   * Locale de formatage. « ar » seul donne des chiffres latins dans les navigateurs (CLDR) :
   * on impose les chiffres arabes-indiens (٠١٢٣…) quand l'application est en arabe.
   */
  private locale(): string { const language = this.language(); return language === 'ar' ? 'ar-u-nu-arab' : language; }
  labels(values: readonly string[] | null | undefined): string { return values?.map(value => this.t(value)).join(' · ') ?? ''; }
  private stored(): Language {
    try { const value = localStorage.getItem('adad-language'); if (value === 'en' || value === 'ar') return value; } catch { /* Guest default. */ }
    return 'fr';
  }
}
