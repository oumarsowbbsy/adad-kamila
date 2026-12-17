import '@angular/compiler';
import '../../../../test-setup';
import {afterEach, describe, expect, it} from 'vitest';
import {TestBed} from '@angular/core/testing';
import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {LanguageService} from '../../../core/services/language.service';
import {ContactCardComponent} from './contact-card.component';

describe('Contact card', () => {
  afterEach(() => { TestBed.resetTestingModule(); localStorage.removeItem('adad-language'); });

  function create() {
    TestBed.configureTestingModule({imports: [ContactCardComponent], providers: [provideHttpClient(), provideHttpClientTesting()]});
    const fixture = TestBed.createComponent(ContactCardComponent);
    fixture.detectChanges();
    return {fixture, http: TestBed.inject(HttpTestingController)};
  }

  it('shows the email and WhatsApp contact without an account', async () => {
    const {fixture, http} = create();
    http.expectOne('/api/v1/app-config').flush({screenProtection: true, contact: {email: 'contact@example.org', whatsapp: '221771234567'}});
    await fixture.whenStable(); fixture.detectChanges();
    const card: HTMLElement = fixture.nativeElement.querySelector('.contact-card');
    expect(card.querySelector('a[href="mailto:contact@example.org"]')).not.toBeNull();
    expect(card.querySelector('a[href^="https://wa.me/221771234567"]')?.textContent).toContain('+221771234567');
    // En arabe : chiffres arabes à l'écran, mais le lien garde le vrai numéro.
    const language = TestBed.inject(LanguageService);
    language.language.set('ar'); fixture.detectChanges();
    expect(card.querySelector('a[href^="https://wa.me/221771234567"]')?.textContent).toContain('+٢٢١٧٧١٢٣٤٥٦٧');
    language.language.set('fr');
  });

  it('keeps the default email when the server is unreachable', async () => {
    const {fixture, http} = create();
    http.expectOne('/api/v1/app-config').error(new ProgressEvent('error'));
    await fixture.whenStable(); fixture.detectChanges();
    const card: HTMLElement = fixture.nativeElement.querySelector('.contact-card');
    expect(card.querySelector('a[href="mailto:dooka.adad.kamila@gmail.com"]')).not.toBeNull();
    expect(card.querySelector('a[href^="https://wa.me/"]')).toBeNull();
  });
});
