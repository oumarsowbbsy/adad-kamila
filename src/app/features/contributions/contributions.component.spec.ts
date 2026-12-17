import '@angular/compiler';
import '../../../test-setup';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {TestBed} from '@angular/core/testing';
import {signal} from '@angular/core';
import {HttpErrorResponse} from '@angular/common/http';
import {of, Subject, throwError} from 'rxjs';
import {ContributionsComponent} from './contributions.component';
import {AuthService} from '../../core/services/auth.service';
import {Contribution, ContributionDetails, ContributionPage, ContributionsApi} from '../../core/services/contributions.api';

const proposal = (ownerId: string): Contribution => ({
  id: 'proposal-' + ownerId, ownerId, content: {declaredValue: 66, text: 'الله', type: 'WORDS', system: 'maghrebin',
    sourceReference: 'Source test', comment: '', surahNumber: null, ayahFrom: null, ayahTo: null},
  normalized: 'الله', calculatedValue: 66, profile: {system: 'maghrebin', system_version: '1.0', mode: 'standard', normalization_version: '1.0'},
  status: 'PENDING', reviewComment: '', revision: 1, knowledgeEntryId: null, publishedId: null,
  proofName: null, proofType: null, proofSize: null, createdAt: '2026-11-05T00:00:00Z', updatedAt: '2026-11-05T00:00:00Z'
});

describe('ContributionsComponent', () => {
  const auth = {authenticated: signal(true), userId: signal('alice'), available: signal(true), busy: signal(false),
    error: signal<string | null>(null), login: vi.fn(), register: vi.fn()};
  const api = {list: vi.fn(), get: vi.fn(), submit: vi.fn(), revise: vi.fn(), proof: vi.fn()};
  beforeEach(() => {
    vi.resetAllMocks(); auth.authenticated.set(true); auth.userId.set('alice');
    api.list.mockReturnValue(of({items: [], nextPage: null}));
    TestBed.configureTestingModule({imports: [ContributionsComponent], providers: [
      {provide: AuthService, useValue: auth}, {provide: ContributionsApi, useValue: api}
    ]});
  });
  afterEach(() => TestBed.resetTestingModule());
  const create = async () => {
    const fixture = TestBed.createComponent(ContributionsComponent);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    return fixture;
  };

  it('présente un accès à la connexion aux invités et ne charge aucune donnée privée', async () => {
    auth.authenticated.set(false); auth.userId.set('');
    const fixture = await create();
    expect(api.list).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Connectez-vous');
  });

  it('ignore une ancienne réponse de liste lors d’un changement de compte', async () => {
    const alice = new Subject<ContributionPage>(), bob = new Subject<ContributionPage>();
    api.list.mockReturnValueOnce(alice).mockReturnValueOnce(bob);
    const fixture = TestBed.createComponent(ContributionsComponent);
    fixture.detectChanges();
    auth.userId.set('bob'); fixture.detectChanges();
    alice.next({items: [proposal('alice')], nextPage: null}); await Promise.resolve();
    bob.next({items: [proposal('bob')], nextPage: null}); await fixture.whenStable();
    expect(fixture.componentInstance.items().map(entry => entry.ownerId)).toEqual(['bob']);
  });

  it('efface les données et ignore une soumission qui termine après la déconnexion', async () => {
    const fixture = await create(), component = fixture.componentInstance;
    const pending = new Subject<ContributionDetails>(); api.submit.mockReturnValue(pending);
    component.newContribution(); component.draft = {...proposal('alice').content};
    const saving = component.save();
    auth.authenticated.set(false); auth.userId.set(''); fixture.detectChanges();
    pending.next({entry: proposal('alice'), events: []}); await saving;
    expect(component.items()).toEqual([]); expect(component.selected()).toBeNull(); expect(component.formVisible()).toBe(false);
  });

  it('préserve le formulaire et affiche un conflit serveur pour permettre une correction', async () => {
    const fixture = await create(), component = fixture.componentInstance;
    api.submit.mockReturnValue(throwError(() => new HttpErrorResponse({status: 409, error: {message: 'Proposition déjà existante'}})));
    component.newContribution(); component.draft = {...proposal('alice').content};
    await component.save();
    expect(component.error()).toBe('Proposition déjà existante'); expect(component.formVisible()).toBe(true);
    expect(component.draft.text).toBe('الله'); expect(component.busy()).toBe(false);
  });

  it('transmet la révision et le choix de retrait du justificatif lors d’une correction', async () => {
    const fixture = await create(), component = fixture.componentInstance;
    const entry = {...proposal('alice'), status: 'NEEDS_CORRECTION' as const, revision: 3};
    api.revise.mockReturnValue(of({entry: {...entry, status: 'PENDING', revision: 4}, events: []}));
    component.edit(entry); component.removeProof = true;
    await component.save();
    expect(api.revise).toHaveBeenCalledWith(entry, entry.content, null, true);
    expect(component.selected()?.entry.revision).toBe(4); expect(component.formVisible()).toBe(false);
  });
});
