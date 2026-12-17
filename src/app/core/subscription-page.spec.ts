import {describe, expect, it, vi} from 'vitest';
import {TestBed} from '@angular/core/testing';
import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {subscribeOutsideApp, subscriptionPageUrl, takeSubscriptionLink} from './subscription-page';
import {SubscriptionApi} from './services/subscription.api';

describe('page d’abonnement hors de l’application', () => {
  it('ne concerne que l’iPhone', () => {
    expect(subscribeOutsideApp('ios')).toBe(true);
    expect(subscribeOutsideApp('android')).toBe(false);
    expect(subscribeOutsideApp('web')).toBe(false);
  });

  it('pointe vers le site publié, avec le code à usage unique', () => {
    expect(subscriptionPageUrl(undefined, 'https://adadkamila.com')).toBe('https://adadkamila.com/mobile/?abonnement=1');
    expect(subscriptionPageUrl('a-b_c', 'https://adadkamila.com')).toBe('https://adadkamila.com/mobile/?abonnement=a-b_c');
  });

  it('consomme le code du lien et le retire de l’adresse', () => {
    const history = {state: null, replaceState: vi.fn()} as unknown as History;
    expect(takeSubscriptionLink({href: 'https://adadkamila.com/mobile/?abonnement=xyz&lang=ar#x'} as Location, history)).toBe('xyz');
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/mobile/?lang=ar#x');
    expect(takeSubscriptionLink({href: 'https://adadkamila.com/mobile/'} as Location, history)).toBeNull();
  });

  it('le jeton du site remplace la connexion pour le statut et les demandes', () => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    const api = TestBed.inject(SubscriptionApi), http = TestBed.inject(HttpTestingController);
    api.handoff.set({token: 'jeton', email: 'client@example.com', expiresAt: Date.now() + 60_000});
    api.status().subscribe();
    expect(http.expectOne('/api/v1/subscription/handoff').request.headers.get('X-Adad-Handoff')).toBe('jeton');
    api.request('WHATSAPP').subscribe();
    expect(http.expectOne('/api/v1/subscription/handoff/request').request.headers.get('X-Adad-Handoff')).toBe('jeton');
    api.handoff.set(null);
    api.status().subscribe();
    http.expectOne('/api/v1/subscription');
    sessionStorage.clear();
  });
});
