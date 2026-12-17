import '@angular/compiler';
import '../../../test-setup';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {TestBed} from '@angular/core/testing';
import {signal} from '@angular/core';
import {of} from 'rxjs';
import {LanguageService} from './language.service';
import {HelpComponent} from '../../features/help/help.component';
import {AuthService} from './auth.service';
import {SupportApi} from './support.api';
import {provideHttpClient} from '@angular/common/http';
import {provideHttpClientTesting} from '@angular/common/http/testing';

describe('Application languages', () => {
  beforeEach(() => { localStorage.removeItem('adad-language'); TestBed.configureTestingModule({}); });
  afterEach(() => { TestBed.resetTestingModule(); localStorage.removeItem('adad-language'); document.documentElement.lang = 'fr'; document.documentElement.dir = 'ltr'; });
  it('translates the calculations written in French by the server', () => {
    const language = TestBed.inject(LanguageService);
    language.language.set('en');
    expect(language.calculation('644 = valeur Abjad d’un contenu sensible')).toBe('644 = Abjad value of sensitive content');
    expect(language.calculation('644 = valeur Abjad de « كلمة »')).toBe('644 = Abjad value of “كلمة”');
    expect(language.calculation("Calcul d'un contenu sensible")).toBe('Calculation of sensitive content');
    language.language.set('ar');
    expect(language.calculation('644 = valeur Abjad d’un contenu sensible')).toBe('٦٤٤ = القيمة الأبجدية لمحتوى حساس');
    expect(language.longDate('2026-12-24T12:00:00Z')).toBe('٢٤ ديسمبر ٢٠٢٦');
    expect(language.calculation('644 = 4 × 161')).toBe('٦٤٤ = ٤ × ١٦١');
    language.language.set('fr');
    expect(language.calculation('644 = valeur Abjad d’un contenu sensible')).toBe('644 = valeur Abjad d’un contenu sensible');
    expect(language.calculation(undefined)).toBe('');
  });
  it('updates existing labels, errors, document direction and stored preference immediately', () => {
    const language = TestBed.inject(LanguageService);
    language.language.set('en'); TestBed.tick();
    expect(language.t('Aide et contact')).toBe('Help and contact');
    const displayed = language.t('Paramètres enregistrés.');
    language.language.set('ar'); TestBed.tick();
    expect(language.error(displayed)).toBe('تم حفظ الإعدادات.');
    expect(language.error('Les paramètres ont changé. Actualisez-les.')).toBe('تغيرت الإعدادات. حدّثها.');
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    expect(localStorage.getItem('adad-language')).toBe('ar');
    language.language.set('fr'); TestBed.tick();
    expect(language.t('Aide et contact')).toBe('Aide et contact');
    expect(document.documentElement.dir).toBe('ltr');
  });
  it('formats numbers and dates for each language and localizes unknown errors', () => {
    const language = TestBed.inject(LanguageService);
    language.language.set('ar');
    // Chiffres arabes-indiens imposés en arabe (la locale « ar » seule donne des chiffres latins).
    expect(language.number(1234)).toBe('١٬٢٣٤');
    expect(language.date('2026-11-05T12:00:00Z')).toBe(new Intl.DateTimeFormat('ar-u-nu-arab', {dateStyle: 'medium', timeStyle: 'short'}).format(new Date('2026-11-05T12:00:00Z')));
    expect(language.date('2026-11-05T12:00:00Z')).not.toMatch(/[0-9]/);
    expect(language.digits('66 × 2 + 4')).toBe('٦٦ × ٢ + ٤');
    language.language.set('fr');
    expect(language.digits('66 × 2 + 4')).toBe('66 × 2 + 4');
    language.language.set('ar');
    expect(language.error('Unexpected proxy exception')).toBe('تعذر إتمام العملية. يرجى المحاولة مجدداً.');
    expect(language.t('Istikhradj de {0}', [66])).not.toContain('{0}');
  });
  it('translates the help interface without translating user-written subjects or replies', async () => {
    TestBed.configureTestingModule({imports: [HelpComponent], providers: [
      {provide: AuthService, useValue: {authenticated: signal(true), userId: signal('test-user'), available: signal(true), busy: signal(false), error: signal(null), login: vi.fn(), register: vi.fn()}},
      {provide: SupportApi, useValue: {list: vi.fn(() => of({items: [], nextPage: null}))}},
      provideHttpClient(), provideHttpClientTesting()
    ]});
    const language = TestBed.inject(LanguageService); language.language.set('en');
    const fixture = TestBed.createComponent(HelpComponent); fixture.detectChanges(); await fixture.whenStable();
    fixture.componentInstance.selected.set({ticket: {id: 'test', category: 'QUESTION', reason: null, subject: 'Questions fréquentes', context: null, status: 'CLOSED', revision: 1, createdAt: '2026-11-05T12:00:00Z', updatedAt: '2026-11-05T12:00:00Z'},
      messages: [{author: 'USER', body: 'Questions fréquentes', status: 'CLOSED', revision: 1, createdAt: '2026-11-05T12:00:00Z'}]});
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('h1').textContent).toBe('Help and contact');
    expect(fixture.nativeElement.querySelector('.message p').textContent).toBe('Questions fréquentes');
    language.language.set('ar'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('h1').textContent).toBe('المساعدة والتواصل');
    expect(fixture.nativeElement.querySelector('.message p').textContent).toBe('Questions fréquentes');
  });
});
