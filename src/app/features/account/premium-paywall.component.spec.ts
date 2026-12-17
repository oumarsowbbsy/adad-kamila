import {afterEach, describe, expect, it, vi} from 'vitest';
import {signal} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {AuthService} from '../../core/services/auth.service';
import {PremiumPaywallComponent} from './premium-paywall.component';
import {hasPremiumIntent} from './subscription-card.component';
import {SUBSCRIBE_OUTSIDE_APP, SubscriptionPage} from '../../core/subscription-page';

const offer = {enabled: true, whatsappNumber: '221760000000', durationMonths: 12, priceLabel: '30000', paypalMeUrl: '', mobileMoneyNumber: '221760000000'};

describe('PremiumPaywallComponent', () => {
  afterEach(() => { document.querySelectorAll('.layer').forEach(e => e.remove()); localStorage.clear(); vi.restoreAllMocks(); });

  const page = {open: vi.fn(async () => undefined)};
  async function create(authenticated: boolean, outside = false) {
    const auth = {authenticated: signal(authenticated), available: signal(true), busy: signal(false), login: vi.fn(), register: vi.fn()};
    TestBed.configureTestingModule({imports: [PremiumPaywallComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), {provide: AuthService, useValue: auth}, {provide: SUBSCRIBE_OUTSIDE_APP, useValue: outside}, {provide: SubscriptionPage, useValue: page}]});
    const fixture = TestBed.createComponent(PremiumPaywallComponent);
    fixture.componentRef.setInput('limit', 5);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController).expectOne('/api/v1/subscription/offer').flush(offer);
    await fixture.whenStable(); fixture.detectChanges();
    return {fixture, auth};
  }
  const text = () => (document.querySelector('.sheet')?.textContent ?? '').replace(/\s/g, ' ');
  const click = (label: string) => [...document.querySelectorAll<HTMLElement>('.sheet ion-button')].find(b => b.textContent?.includes(label))!.click();

  it('montre les avantages et le prix, puis les moyens de paiement à un visiteur', async () => {
    const {fixture, auth} = await create(false);
    expect(text()).toContain('Vos 5 essais gratuits sont utilisés');
    expect(text()).toMatch(/30.000 FCFA/);
    expect(text()).toContain('Recherche inverse illimitée');
    click('S’abonner'); fixture.detectChanges();
    expect(text()).toContain('Wave');
    expect(text()).toContain('Orange Money');
    click('Créer un compte');
    expect(auth.register).toHaveBeenCalled();
    expect(hasPremiumIntent()).toBe(true);
  });

  it('compte connecté : « S’abonner » demande le panneau de paiement', async () => {
    const {fixture} = await create(true);
    const subscribe = vi.fn();
    fixture.componentInstance.subscribe.subscribe(subscribe);
    click('S’abonner');
    expect(subscribe).toHaveBeenCalled();
  });

  it('iPhone : « S’abonner sur le site » ouvre la page du site, sans paiement dans l’application', async () => {
    const {fixture} = await create(true, true);
    const subscribe = vi.fn(), closed = vi.fn();
    fixture.componentInstance.subscribe.subscribe(subscribe);
    fixture.componentInstance.closed.subscribe(closed);
    expect(text()).toContain('La page d’abonnement s’ouvre dans votre navigateur');
    click('S’abonner sur le site');
    expect(page.open).toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
    expect(closed).toHaveBeenCalled();
  });
});
