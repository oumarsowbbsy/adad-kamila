import {describe, expect, it} from 'vitest';
import {TestBed} from '@angular/core/testing';
import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {PremiumOfferPreviewComponent} from './premium-offer-preview.component';

describe('PremiumOfferPreviewComponent', () => {
  function create() {
    TestBed.configureTestingModule({imports: [PremiumOfferPreviewComponent], providers: [provideHttpClient(), provideHttpClientTesting()]});
    const fixture = TestBed.createComponent(PremiumOfferPreviewComponent);
    fixture.detectChanges();
    return {fixture, http: TestBed.inject(HttpTestingController)};
  }

  it('montre le prix du Premium à un visiteur non inscrit', async () => {
    const {fixture, http} = create();
    http.expectOne('/api/v1/subscription/offer').flush({enabled: true, whatsappNumber: '', durationMonths: 12, priceLabel: '30000'});
    await fixture.whenStable(); fixture.detectChanges();
    const text = fixture.nativeElement.textContent.replace(/\s/g, ' ');
    expect(text).toMatch(/30.000 FCFA/);
    expect(text).toContain('12 mois');
  });

  it('n’affiche rien si l’offre est désactivée ou indisponible', async () => {
    const {fixture, http} = create();
    http.expectOne('/api/v1/subscription/offer').flush('x', {status: 503, statusText: 'Service Unavailable'});
    await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.premium')).toBeNull();
  });
});
