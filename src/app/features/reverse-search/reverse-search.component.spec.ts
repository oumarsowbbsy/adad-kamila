import {TestBed} from '@angular/core/testing';
import {signal} from '@angular/core';
import {HttpResponse, HttpErrorResponse} from '@angular/common/http';
import {of, Subject, throwError} from 'rxjs';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {ReverseSearchComponent} from './reverse-search.component';
import {ClassifiedSearchResponse, EngineResult, PublishedCorrespondence, ReverseSearchApi} from './reverse-search.api';
import {AuthService} from '../../core/services/auth.service';
import {AccountStore} from '../../core/services/account.store';
import {FavoritesApi} from '../../core/services/favorites.api';

const example450: PublishedCorrespondence = {
  id: '6e9e9aa0-9d7b-5444-9217-629c4288b315', value: 450, category: 'COMBINATIONS',
  payload: {original: 'لطيف + كافي + دافع + مجيب', type: 'EXACT',
    calculation: '450 = 129 + 111 + 155 + 55', hasMultipliers: false,
    components: [
      {id: 'latif', text: 'لطيف', unitValue: 129, multiplier: 1},
      {id: 'kafi', text: 'كافي', unitValue: 111, multiplier: 1},
      {id: 'dafi', text: 'دافع', unitValue: 155, multiplier: 1},
      {id: 'mujib', text: 'مجيب', unitValue: 55, multiplier: 1}
    ]}
};

const classified = (published: PublishedCorrespondence[], results: EngineResult[] = []) => new HttpResponse<ClassifiedSearchResponse>({body: {
  value: 644, system: 'maghrebin', algorithmVersion: 'reverse-kb-5', truncated: false,
  factorPairs: [], published, results}});

describe('ReverseSearchComponent: classified reverse search on mobile', () => {
  const api = {getQuota: vi.fn(), search: vi.fn(), istikhradj: vi.fn()};
  const auth = {authenticated: signal(true), userId: signal('test'), available: signal(true),
    busy: signal(false), error: signal<string | null>(null), login: vi.fn(), register: vi.fn()};
  const scroll = vi.fn();
  const originalScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');

  beforeEach(() => {
    vi.resetAllMocks();
    api.getQuota.mockReturnValue(of({unlimited: true, remaining: null}));
    api.search.mockReturnValue(of(classified([example450])));
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {configurable: true, value: scroll});
    TestBed.configureTestingModule({imports: [ReverseSearchComponent], providers: [
      {provide: ReverseSearchApi, useValue: api}, {provide: AuthService, useValue: auth},
      {provide: AccountStore, useValue: {preferences: signal({defaultSystem: 'maghrebin'})}},
      {provide: FavoritesApi, useValue: {save: vi.fn()}}
    ]});
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    if (originalScroll) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScroll);
    else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  });
  const create = async () => {
    const fixture = TestBed.createComponent(ReverseSearchComponent);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    return fixture;
  };

  it('renders the approved 450 combination and reveals the results after rendering', async () => {
    const fixture = await create(), component = fixture.componentInstance;
    component.numberValue = 450;
    await component.search(); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(api.search).toHaveBeenCalledWith(450, 'maghrebin');
    expect(fixture.nativeElement.querySelector('article.result h3').textContent).toContain(example450.payload.original);
    expect(component.visibleResults()).toHaveLength(1);
    const panel = fixture.nativeElement.querySelector('.search-results');
    expect(document.activeElement).toBe(panel);
    expect(scroll).toHaveBeenCalledWith({block: 'start'});
    // Les résultats ont leur propre page : la saisie est masquée jusqu'au retour.
    expect(fixture.nativeElement.querySelector('.search-view').hidden).toBe(true);
    expect(fixture.nativeElement.querySelector('.results-bar app-favorite-button')).not.toBeNull();
  });

  it('returns to the filled form from the results page', async () => {
    const fixture = await create(), component = fixture.componentInstance;
    component.numberValue = 450;
    await component.search(); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('.results-back') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(component.resultsOpen()).toBe(false);
    expect(fixture.nativeElement.querySelector('.results-view')).toBeNull();
    expect(fixture.nativeElement.querySelector('.search-view').hidden).toBe(false);
    expect(component.numberValue).toBe(450);
  });

  it('reveals an empty search response so the user can see its outcome', async () => {
    api.search.mockReturnValue(of(classified([])));
    const fixture = await create(); fixture.componentInstance.numberValue = 450;
    await fixture.componentInstance.search(); fixture.detectChanges(); await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.search-results').textContent).toContain('Aucun Istikhradj');
    expect(scroll).toHaveBeenCalledOnce();
  });

  it('keeps the form in place when the search fails', async () => {
    api.search.mockReturnValue(throwError(() => new HttpErrorResponse({status: 503})));
    const fixture = await create(); fixture.componentInstance.numberValue = 450;
    await fixture.componentInstance.search(); fixture.detectChanges(); await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('indisponible');
    expect(scroll).not.toHaveBeenCalled();
  });

  it('ignores a response when the user has left the search screen', async () => {
    const pending = new Subject<HttpResponse<ClassifiedSearchResponse>>();
    api.search.mockReturnValue(pending);
    const fixture = await create(), component = fixture.componentInstance;
    component.numberValue = 450;
    const searching = component.search();
    fixture.destroy();
    pending.next(classified([example450])); await searching;
    expect(component.results()).toEqual([]);
    expect(scroll).not.toHaveBeenCalled();
  });

  it('shows the surah and verse numbers on Quran results only', async () => {
    const entry = (id: string, quran?: {surah: number; from: number; to: number}) => ({id, original: id, normalized: id, value: 983, letterCount: 10, revision: 1, version: 1,
      profile: {system: 'maghrebin', system_version: '1', normalization_version: '1'}, status: 'VERIFIED', editorialStatus: 'APPROVED', origin: 'EDITORIAL',
      source: {reference: 'ref', type: 'QURAN'}, ...(quran ? {quran: {...quran, level: 'AYAH', representation: 'ORIGINAL'}} : {})});
    const trace = (entries: ReturnType<typeof entry>[]) => ({method: 'KNOWN_CORRESPONDENCE', validation: 'PUBLISHED_BY_ADMIN', publishedAt: '2026-12-01T00:00:00Z', entries});
    const verse: PublishedCorrespondence = {id: 'verse', value: 983, category: 'QURAN',
      payload: {original: 'آية', type: 'EXACT', traceability: trace([entry('a', {surah: 2, from: 255, to: 255}), entry('b', {surah: 2, from: 255, to: 255})])}};
    const range: PublishedCorrespondence = {id: 'range', value: 983, category: 'QURAN',
      payload: {original: 'آيات', type: 'EXACT', traceability: trace([entry('c', {surah: 112, from: 1, to: 4})])}};
    const word: PublishedCorrespondence = {id: 'word', value: 983, category: 'WORDS',
      payload: {original: 'كلمة', type: 'EXACT', traceability: trace([entry('d', {surah: 2, from: 1, to: 1})])}};
    api.search.mockReturnValue(of(classified([verse, range, word])));
    const fixture = await create(), component = fixture.componentInstance;
    component.numberValue = 983;
    await component.search(); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const refs = [...fixture.nativeElement.querySelectorAll('.quran-ref')].map((el: Element) => el.textContent!.trim());
    expect(refs).toEqual(expect.arrayContaining(['Sourate 2 · verset 255', 'Sourate 112 · versets 1 à 4']));
    expect(refs).toHaveLength(2);
    expect(component.quranReferences(word)).toEqual([]);
  });

  it('displays and copies the masked text of a published sensitive occurrence', async () => {
    const masked: PublishedCorrespondence = {id: 'masked', value: 644, category: 'TALSAM',
      payload: {original: 'ا•••ص', sensitive: true, type: 'EXACT', components: [],
        calculation: '644 = valeur Abjad d’un contenu sensible',
        traceability: {method: 'KNOWN_CORRESPONDENCE', validation: 'PUBLISHED_BY_ADMIN', publishedAt: '2026-11-09T00:00:00Z', entries: []}}};
    api.search.mockReturnValue(of(classified([masked])));
    const fixture = await create();fixture.componentInstance.numberValue = 644;
    await fixture.componentInstance.search();fixture.detectChanges();await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('article.result h3').textContent).toContain('ا•••ص');
    expect(fixture.nativeElement.textContent).toContain('Contenu sensible : texte masqué volontairement.');
    const previous = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {writeText}});
    try {
      await fixture.componentInstance.copyResult(masked);
      expect(writeText).toHaveBeenCalledOnce();
      expect(writeText.mock.calls[0][0]).toContain('ا•••ص');
      expect(writeText.mock.calls[0][0]).not.toContain('اهم سقك حلع يص');
    } finally {
      if (previous) Object.defineProperty(navigator, 'clipboard', previous);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('presents the simplest combinations first, whatever their type', async () => {
    const part = (id: string, category: 'ALLAH_NAMES' | 'WORDS', unitValue: number, multiplier = 1) => ({id, text: id, category, unitValue, multiplier});
    const generated = (classification: EngineResult['classification'], type: EngineResult['type'], components: EngineResult['components']): EngineResult =>
      ({classification, type, value: 644, expression: components.map(c => c.text).join(' + '), calculation: '644', elementCount: components.length, components, known: null});
    const fourMixed = generated('MIXED_COMBINATION', 'SUM', [part('a', 'WORDS', 100), part('b', 'ALLAH_NAMES', 200), part('c', 'WORDS', 300), part('d', 'WORDS', 44)]);
    const twoMixed = generated('MIXED_COMBINATION', 'SUM', [part('e', 'ALLAH_NAMES', 600), part('f', 'WORDS', 44)]);
    const threeWords = generated('COMBINATION', 'SUM', [part('j', 'WORDS', 600), part('k', 'WORDS', 40), part('l', 'WORDS', 4)]);
    const twoNames = generated('NAME_COMBINATION', 'SUM', [part('g', 'ALLAH_NAMES', 500), part('h', 'ALLAH_NAMES', 144)]);
    const threeNames = generated('NAME_COMBINATION', 'SUM', [part('n', 'ALLAH_NAMES', 600), part('o', 'ALLAH_NAMES', 40), part('p', 'ALLAH_NAMES', 4)]);
    const double = generated('MULTIPLICATION', 'MULTIPLIER', [part('i', 'WORDS', 322, 2)]);
    const exact: EngineResult = {classification: 'WORDS', type: 'EXACT', value: 644, expression: 'كلمة', calculation: '644', elementCount: 1, components: [],
      known: {id: 'w', original: 'كلمة', category: 'WORDS', sourceReference: 'Réf. 1'}};
    api.search.mockReturnValue(of(classified([], [double, threeNames, fourMixed, threeWords, twoMixed, exact, twoNames])));
    const fixture = await create(), component = fixture.componentInstance;
    component.numberValue = 644;
    await component.search(); fixture.detectChanges(); await fixture.whenStable();
    // Élément exact, puis de la plus simple à la plus complexe quel que soit le type : sommes de 2, de 3, de 4,
    // et enfin la multiplication. À simplicité égale seulement, les noms d'Allah seuls passent devant.
    expect(component.visibleResults().map(item => item.generated?.expression))
      .toEqual(['كلمة', 'g + h', 'e + f', 'n + o + p', 'j + k + l', 'a + b + c + d', 'i']);
  });

  it('classifies registered and computed results by type and filters them', async () => {
    const exact: EngineResult = {classification: 'WORDS', type: 'EXACT', value: 644, expression: 'كلمة', calculation: '644 = valeur Abjad de « كلمة »',
      elementCount: 1, components: [], known: {id: 'w', original: 'كلمة', category: 'WORDS', sourceReference: 'Réf. 1'}};
    const multiple: EngineResult = {classification: 'MULTIPLICATION', type: 'MULTIPLIER', value: 644, expression: '4 × مانع', calculation: '644 = 4 × 161',
      elementCount: 1, components: [{id: 'm', text: 'مانع', category: 'ALLAH_NAMES', unitValue: 161, multiplier: 4}], known: null};
    const names = {...example450, payload: {...example450.payload, classification: 'NAME_COMBINATION' as const}};
    api.search.mockReturnValue(of(classified([names], [multiple, exact])));
    const fixture = await create(), component = fixture.componentInstance;
    component.numberValue = 644;
    await component.search(); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(component.visibleResults().map(item => item.classification)).toEqual(['WORDS', 'NAME_COMBINATION', 'MULTIPLICATION']);
    const chips = [...fixture.nativeElement.querySelectorAll('.class-chip')]
      .map((el: Element) => `${el.querySelector('.name')!.textContent!.trim()} ${el.querySelector('.count')!.textContent!.trim()}`);
    expect(chips).toEqual(['Tous 3', 'Mots 1', 'Combinaisons de noms 1', 'Multiplications 1']);
    expect(fixture.nativeElement.querySelector('.results-total').getAttribute('aria-label')).toContain('3 résultat(s)');
    const types = [...fixture.nativeElement.querySelectorAll('article.result .type')].map((el: Element) => el.textContent!.trim());
    expect(types).toEqual(['Mot', 'Combinaison de noms', 'Multiplication d’un élément']);
    expect(fixture.nativeElement.textContent).not.toMatch(/[Vv]alidé/);
    component.setClassificationFilter('MULTIPLICATION'); fixture.detectChanges();
    expect(component.visibleResults()).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('article.result h3').textContent).toContain('4 × مانع');
  });

  it('lists simpler name combinations first, names of Allah alone winning only ties', async () => {
    const part = (id: string, category: 'ALLAH_NAMES' | 'PROPHET_NAMES', unitValue: number, multiplier = 1) => ({id, text: id, category, unitValue, multiplier});
    const make = (expression: string, components: EngineResult['components']): EngineResult => ({classification: 'NAME_COMBINATION',
      type: components.some(c => c.multiplier > 1) ? 'MIXED' : 'SUM', value: 300, expression, calculation: '', elementCount: components.length, components, known: null});
    const withProphet = make('prophet', [part('a', 'ALLAH_NAMES', 100), part('m', 'PROPHET_NAMES', 200)]);
    const multiplied = make('multiplied', [part('b', 'ALLAH_NAMES', 100, 2), part('c', 'ALLAH_NAMES', 100)]);
    const longSum = make('long', [part('d', 'ALLAH_NAMES', 100), part('e', 'ALLAH_NAMES', 100), part('f', 'ALLAH_NAMES', 100)]);
    const shortSum = make('short', [part('g', 'ALLAH_NAMES', 150), part('h', 'ALLAH_NAMES', 150)]);
    api.search.mockReturnValue(of(classified([], [withProphet, multiplied, longSum, shortSum])));
    const fixture = await create(), component = fixture.componentInstance;
    component.numberValue = 300;
    await component.search();
    expect(component.visibleResults().map(item => item.generated!.expression)).toEqual(['short', 'prophet', 'long', 'multiplied']);
  });
});
