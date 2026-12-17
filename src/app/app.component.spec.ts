import {signal} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {AppComponent} from './app.component';
import {AuthService} from './core/services/auth.service';
import {provideHttpClient} from '@angular/common/http';
import {provideHttpClientTesting} from '@angular/common/http/testing';
import {SubscriptionLink} from './features/web-access/subscription-link';

describe('AppComponent', () => {
  function create(admin: boolean, authenticated = admin, subscribing = false) {
    const auth = {admin: signal(admin), authenticated: signal(authenticated), available: signal(true), error: signal(null), busy: signal(false),
      email: signal(authenticated ? 'client@example.com' : ''), login: vi.fn(), logout: vi.fn()};
    TestBed.configureTestingModule({imports: [AppComponent], providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), {provide: AuthService, useValue: auth},
      {provide: SubscriptionLink, useValue: {active: signal(subscribing), opening: signal(false), start: vi.fn()}}]});
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    return {fixture, auth, el: fixture.nativeElement as HTMLElement};
  }

  it('version web : un visiteur ne voit qu’un bouton de connexion, pas l’application', () => {
    const {el, auth} = create(false);
    const gate = el.querySelector('app-web-access-gate')?.textContent ?? '';
    expect(gate).not.toMatch(/administrat|Google Play/);
    expect(el.querySelector('ion-router-outlet')).toBeNull();
    [...el.querySelectorAll<HTMLElement>('ion-button')].find(b => b.textContent?.includes('Se connecter'))!.click();
    expect(auth.login).toHaveBeenCalled();
  });

  it('version web : un compte non administrateur peut se déconnecter', () => {
    const {el} = create(false, true);
    expect(el.textContent).toContain('n’a pas accès à cette page');
    expect(el.querySelector('ion-router-outlet')).toBeNull();
  });

  it('version web : un administrateur accède à l’application', () => {
    const {el} = create(true);
    expect(el.querySelector('app-web-access-gate')).toBeNull();
    expect(el.querySelector('ion-router-outlet')).not.toBeNull();
  });

  it('version web : le lien « S’abonner sur le site » de l’iPhone reste accessible, seul', () => {
    const {el, auth} = create(false, false, true);
    expect(el.textContent).toContain('Connectez-vous avec le compte de votre application pour vous abonner.');
    expect(el.textContent).not.toContain('réservée aux administrateurs');
    expect(el.querySelector('ion-router-outlet')).toBeNull();
    [...el.querySelectorAll<HTMLElement>('ion-button')].find(b => b.textContent?.includes('Se connecter'))!.click();
    expect(auth.login).toHaveBeenCalled();
  });

  it('version web : un compte connecté venu s’abonner voit sa carte Premium', () => {
    const {el} = create(false, true, true);
    expect(el.querySelector('app-subscription-card')).not.toBeNull();
    expect(el.querySelector('ion-router-outlet')).toBeNull();
  });
});
