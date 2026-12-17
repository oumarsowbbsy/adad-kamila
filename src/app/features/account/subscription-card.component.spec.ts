import {signal} from '@angular/core';
import {LanguageService} from '../../core/services/language.service';
import {TestBed} from '@angular/core/testing';
import {of} from 'rxjs';
import {AuthService} from '../../core/services/auth.service';
import {SubscriptionApi, SubscriptionStatus} from '../../core/services/subscription.api';
import {SubscriptionCardComponent, priceWithCurrency} from './subscription-card.component';

describe('SubscriptionCardComponent', () => {
  const api = {status: vi.fn(), offer: vi.fn(), request: vi.fn(() => of(undefined))};
  const status = (offer: Partial<SubscriptionStatus['offer']>): SubscriptionStatus => ({premium: false, endsAt: null, reference: 'AK-ABC123',
    offer: {enabled: true, whatsappNumber: '', durationMonths: 12, priceLabel: '35 000 FCFA', paypalMeUrl: '', mobileMoneyNumber: '', ...offer}});
  const premium = (days: number): SubscriptionStatus => ({...status({whatsappNumber: '221771234567'}), premium: true,
    endsAt: new Date(Date.now() + days * 86_400_000 - 60_000).toISOString()});
  const all = {whatsappNumber: '221771234567', paypalMeUrl: 'https://paypal.me/AdadKamila', mobileMoneyNumber: '221762460682'};

  const render = async (value: SubscriptionStatus) => {
    api.status.mockReturnValue(of(value));
    TestBed.configureTestingModule({imports: [SubscriptionCardComponent], providers: [
      {provide: AuthService, useValue: {email: signal('alice@example.org')}}, {provide: SubscriptionApi, useValue: api}]});
    const fixture = TestBed.createComponent(SubscriptionCardComponent);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    return fixture;
  };
  type Fixture = Awaited<ReturnType<typeof render>>;
  const settle = async (fixture: Fixture) => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
  const el = (fixture: Fixture) => fixture.nativeElement as HTMLElement;
  /** Le panneau de paiement est rattaché à <body>, hors du composant. */
  const layer = (_fixture?: Fixture) => document.body;
  const openSheet = async (fixture: Fixture) => { (el(fixture).querySelector('ion-button.cta') as HTMLElement).click(); await settle(fixture); };
  const acceptCgv = async (fixture: Fixture) => {
    const box = layer(fixture).querySelector('.cgv input') as HTMLInputElement;
    box.checked = true; box.dispatchEvent(new Event('change')); await settle(fixture);
  };
  const tiles = (fixture: Fixture) => [...layer(fixture).querySelectorAll('.method')] as HTMLButtonElement[];
  const choose = async (fixture: Fixture, method: string) => {
    (layer(fixture).querySelector(`.method[data-method=${method}]`) as HTMLButtonElement).click(); await settle(fixture);
  };
  beforeEach(() => api.request.mockClear());
  afterEach(() => { TestBed.resetTestingModule(); vi.restoreAllMocks(); });

  it('adds FCFA to a price entered as digits only in the back-office', () => {
    const format = (value: number) => new Intl.NumberFormat('fr').format(value);
    expect(priceWithCurrency('30000', format).replace(/\s/g, ' ')).toBe('30 000 FCFA');
    expect(priceWithCurrency(' 30 000 ', format).replace(/\s/g, ' ')).toBe('30 000 FCFA');
    expect(priceWithCurrency('35 000 FCFA', format)).toBe('35 000 FCFA');
    expect(priceWithCurrency('32 800 FCFA / 50 € par an', format)).toBe('32 800 FCFA / 50 € par an');
    expect(priceWithCurrency('', format)).toBe('');
  });

  it('shows a compact offer with the price, duration and benefits, and a single subscribe button', async () => {
    const fixture = await render(status(all));
    const text = el(fixture).textContent!;
    expect(text).toContain('35 000 FCFA');
    expect(text).toContain('12 mois · paiement unique');
    expect(text).toContain('Recherche inverse illimitée');
    expect(text).toContain('Sans renouvellement automatique');
    expect(el(fixture).querySelectorAll('ion-button').length).toBe(1);
    expect(layer(fixture).querySelector('.sheet')).toBeNull();
  });

  it('says there is no subscription when no payment method is configured', async () => {
    const fixture = await render(status({enabled: false}));
    expect(el(fixture).textContent).toContain('Pas d’abonnement actif.');
    expect(el(fixture).querySelector('ion-button.cta')).toBeNull();
  });

  it('lists the configured methods, locked until the terms of sale are accepted', async () => {
    const fixture = await render(status(all));
    await openSheet(fixture);
    // Rattaché à <body> : un transform sur un parent ne peut plus le faire sortir de l'écran.
    expect(document.querySelector('.sheet')!.closest('.sheet-layer')!.parentElement).toBe(document.body);
    expect(tiles(fixture).map(tile => tile.querySelector('strong')!.textContent)).toEqual(['Wave', 'Orange Money', 'PayPal', 'Autre moyen de paiement']);
    expect(tiles(fixture).every(tile => tile.disabled)).toBe(true);
    expect((layer(fixture).querySelector('.cgv a') as HTMLAnchorElement).getAttribute('href')).toBe('assets/legal/cgv.html');
    fixture.componentInstance.choose('wave'); await settle(fixture);
    expect(fixture.componentInstance.method()).toBeNull();
    expect(api.request).not.toHaveBeenCalled();
    await acceptCgv(fixture);
    expect(tiles(fixture).some(tile => tile.disabled)).toBe(false);
    expect(el(fixture).textContent).not.toContain('Cochez la case');
  });

  it('guides a Wave payment: amount, number to copy, code, and a prefilled WhatsApp proof', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {value: {writeText}, configurable: true});
    const fixture = await render(status(all));
    await openSheet(fixture); await acceptCgv(fixture); await choose(fixture, 'wave');
    expect(api.request).toHaveBeenCalledWith('MOBILE_MONEY');
    const sheet = layer(fixture).querySelector('.sheet')!;
    expect(sheet.querySelector('h3')!.textContent).toContain('Payer avec Wave');
    expect(sheet.textContent).toContain('35 000 FCFA');
    expect(sheet.querySelector('.copy-row .mono')!.textContent!.trim()).toBe('+221 76 246 06 82');
    (sheet.querySelector('.copy') as HTMLButtonElement).click(); await settle(fixture);
    expect(writeText).toHaveBeenCalledWith('+221762460682');
    expect(sheet.querySelector('.copy')!.textContent!.trim()).toBe('Copié');
    const proof = decodeURIComponent((sheet.querySelector('ion-button.proof') as HTMLElement & {href: string}).href);
    expect(proof).toContain('https://wa.me/221771234567');
    expect(proof).toContain('avec Wave. Mon code : AK-ABC123 (alice@example.org)');
  });

  it('guides an Orange Money payment to the same number', async () => {
    const fixture = await render(status(all));
    await openSheet(fixture); await acceptCgv(fixture); await choose(fixture, 'orange');
    const sheet = layer(fixture).querySelector('.sheet')!;
    expect(sheet.querySelector('h3')!.textContent).toContain('Payer avec Orange Money');
    expect(sheet.querySelector('.copy-row .mono')!.textContent!.trim()).toBe('+221 76 246 06 82');
  });

  it('sends a PayPal payment with the reference copied for the payment note', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {value: {writeText}, configurable: true});
    const fixture = await render(status(all));
    await openSheet(fixture); await acceptCgv(fixture); await choose(fixture, 'paypal');
    expect(api.request).toHaveBeenCalledWith('PAYPAL_ME');
    const pay = layer(fixture).querySelector('ion-button.paypal') as HTMLElement & {href: string};
    expect(pay.href).toBe('https://paypal.me/AdadKamila');
    pay.click(); await settle(fixture);
    expect(writeText).toHaveBeenCalledWith('AK-ABC123');
  });

  it('offers Wero and Revolut when configured, after the mobile money methods', async () => {
    const fixture = await render(status({...all, weroRecipient: '33612345678', revolutMeUrl: 'https://revolut.me/adadkamila'}));
    await openSheet(fixture);
    expect(tiles(fixture).map(tile => tile.querySelector('strong')!.textContent)).toEqual(['Wave', 'Orange Money', 'Wero', 'Revolut', 'PayPal', 'Autre moyen de paiement']);
  });

  it('guides a Wero transfer to a phone number, with a WhatsApp proof', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {value: {writeText}, configurable: true});
    const fixture = await render(status({whatsappNumber: '221771234567', weroRecipient: '33612345678'}));
    await openSheet(fixture); await acceptCgv(fixture); await choose(fixture, 'wero');
    expect(api.request).toHaveBeenCalledWith('WERO');
    const sheet = layer(fixture).querySelector('.sheet')!;
    expect(sheet.querySelector('h3')!.textContent).toContain('Payer avec Wero');
    expect(sheet.textContent).toContain('à ce numéro');
    expect(sheet.querySelector('.copy-row .mono')!.textContent!.trim()).toBe('+33612345678');
    (sheet.querySelector('.copy') as HTMLButtonElement).click(); await settle(fixture);
    expect(writeText).toHaveBeenCalledWith('+33612345678');
    expect(decodeURIComponent((sheet.querySelector('ion-button.proof') as HTMLElement & {href: string}).href)).toContain('avec Wero. Mon code : AK-ABC123');
  });

  it('shows a Wero email address as is', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {value: {writeText}, configurable: true});
    const fixture = await render(status({weroRecipient: 'paiement@example.com'}));
    await openSheet(fixture); await acceptCgv(fixture); await choose(fixture, 'wero');
    const sheet = layer(fixture).querySelector('.sheet')!;
    expect(sheet.textContent).toContain('à cette adresse');
    expect(sheet.querySelector('.copy-row .mono')!.textContent!.trim()).toBe('paiement@example.com');
    (sheet.querySelector('.copy') as HTMLButtonElement).click(); await settle(fixture);
    expect(writeText).toHaveBeenCalledWith('paiement@example.com');
  });

  it('sends a Revolut payment with the reference copied for the payment note', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {value: {writeText}, configurable: true});
    const fixture = await render(status({revolutMeUrl: 'https://revolut.me/adadkamila'}));
    await openSheet(fixture); await acceptCgv(fixture); await choose(fixture, 'revolut');
    expect(api.request).toHaveBeenCalledWith('REVOLUT');
    const pay = layer(fixture).querySelector('ion-button.revolut') as HTMLElement & {href: string};
    expect(pay.href).toBe('https://revolut.me/adadkamila');
    pay.click(); await settle(fixture);
    expect(writeText).toHaveBeenCalledWith('AK-ABC123');
  });

  it('translates the other payment method tile', async () => {
    const fixture = await render(status(all));
    const language = TestBed.inject(LanguageService);
    await openSheet(fixture);
    try {
      language.language.set('en'); fixture.detectChanges();
      expect(document.querySelector('.method[data-method=whatsapp] strong')?.textContent).toBe('Other payment method');
      expect(document.querySelector('.method[data-method=wave] strong')?.textContent).toBe('Wave');
    } finally { language.language.set('fr'); localStorage.removeItem('adad-language'); }
  });

  it('any other payment method opens WhatsApp with a prepared professional message', async () => {
    const fixture = await render(status(all));
    await openSheet(fixture); await acceptCgv(fixture); await choose(fixture, 'whatsapp');
    const sheet = layer(fixture).querySelector('.sheet')!;
    expect(sheet.querySelector('h3')!.textContent).toContain('Autre moyen de paiement');
    const link = decodeURIComponent((sheet.querySelector('ion-button.other-payment') as HTMLElement & {href: string}).href);
    expect(link).toContain('https://wa.me/221771234567');
    expect(link).toContain('Bonjour, je souhaite souscrire à l’abonnement Premium Adad Kamila (12 mois) avec un autre moyen de paiement');
    expect(link).toContain('Mon code de référence : AK-ABC123 (alice@example.org). Merci.');
  });

  it('closes the sheet and comes back to the method list', async () => {
    const fixture = await render(status(all));
    await openSheet(fixture); await acceptCgv(fixture); await choose(fixture, 'whatsapp');
    expect(api.request).toHaveBeenCalledWith('WHATSAPP');
    (layer(fixture).querySelector('.back') as HTMLButtonElement).click(); await settle(fixture);
    expect(tiles(fixture).length).toBe(4);
    document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'})); await settle(fixture);
    expect(layer(fixture).querySelector('.sheet')).toBeNull();
  });

  it('Premium offert : la période gratuite est affichée et l’utilisateur peut s’abonner', async () => {
    const fixture = await render({...premium(30), freePeriod: true});
    const text = el(fixture).textContent ?? '';
    expect(text).toContain('Premium offert');
    expect(text).toContain('35 000 FCFA');
    expect(el(fixture).querySelector('ion-button.cta')?.textContent).toContain('S’abonner');
    await openSheet(fixture);
    expect(layer(fixture).querySelector('.sheet h3')?.textContent).toContain('S’abonner à Premium');
  });

  it('abonnement payé : le bouton propose de renouveler', async () => {
    const fixture = await render({...premium(200), freePeriod: false});
    expect(el(fixture).querySelector('ion-button.cta')?.textContent).toContain('Renouveler mon abonnement');
    expect(el(fixture).textContent).not.toContain('35 000 FCFA');
  });

  it('counts down the remaining days and turns red under 30 days', async () => {
    let fixture = await render(premium(10));
    let countdown = el(fixture).querySelector('.countdown') as HTMLElement;
    expect(countdown.textContent).toContain('il reste 10 jour(s)');
    expect(countdown.classList).toContain('expiring');
    expect(el(fixture).querySelector('.meter')!.classList).toContain('expiring');
    expect(el(fixture).querySelector('ion-button.cta')!.textContent).toContain('Renouveler mon abonnement');
    TestBed.resetTestingModule();
    fixture = await render(premium(200));
    countdown = el(fixture).querySelector('.countdown') as HTMLElement;
    expect(countdown.textContent).toContain('Il reste 200 jour(s) d’abonnement.');
    expect(countdown.classList).not.toContain('expiring');
  });
});
