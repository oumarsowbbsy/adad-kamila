import {beforeEach, describe, expect, it, vi} from 'vitest';
import {authConfig, authRedirectUri} from '../auth.config';
import {AuthService} from './auth.service';
import Keycloak from 'keycloak-js';

const {client} = vi.hoisted(() => ({client: {
  init: vi.fn(), register: vi.fn(), login: vi.fn(), logout: vi.fn(),
  accountManagement: vi.fn(), createAccountUrl: vi.fn(), updateToken: vi.fn(), clearToken: vi.fn(),
  authenticated: false, token: undefined as string | undefined,
  tokenParsed: undefined as Record<string, string> | undefined,
  onAuthSuccess: undefined as (() => void) | undefined,
  onAuthLogout: undefined as (() => void) | undefined,
  onAuthRefreshSuccess: undefined as (() => void) | undefined,
  onAuthRefreshError: undefined as (() => void) | undefined,
  onTokenExpired: undefined as (() => void) | undefined
}}));

vi.mock('keycloak-js', () => ({default: vi.fn(function () { return client; })}));

describe('AuthService', () => {
  let auth: AuthService;

  beforeEach(() => {
    localStorage.removeItem('adad-language');
    vi.resetAllMocks();
    client.authenticated = false;
    client.token = undefined;
    client.tokenParsed = undefined;
    client.init.mockResolvedValue(false);
    auth = new AuthService();
  });

  it('utilise le client web actif avec PKCE et conserve le mode invité', async () => {
    await auth.initialize();
    expect(Keycloak).toHaveBeenCalledWith({...authConfig, clientId: 'adad-mobile'});
    expect(client.init).toHaveBeenCalledWith(expect.objectContaining({
      onLoad: 'check-sso', pkceMethod: 'S256', scope: 'openid profile email', redirectUri: authRedirectUri
    }));
    expect(auth.available()).toBe(true);
    expect(auth.authenticated()).toBe(false);
    expect(await auth.getAccessToken()).toBeNull();
  });

  it('ouvre une inscription Keycloak sans collecter de mot de passe dans l’application', async () => {
    await auth.initialize();
    await auth.register();
    expect(client.register).toHaveBeenCalledWith({redirectUri: authRedirectUri, locale: 'fr'});
  });

  it('garde la même adresse de retour pour la connexion', async () => {
    await auth.initialize();
    await auth.login();
    expect(client.login).toHaveBeenCalledWith({redirectUri: authRedirectUri, locale: 'fr'});
  });

  it('signale une indisponibilité sans bloquer le démarrage invité', async () => {
    client.init.mockRejectedValue(new Error('offline'));
    await auth.initialize();
    await auth.register();
    expect(auth.available()).toBe(false);
    expect(auth.authenticated()).toBe(false);
    expect(auth.error()).toContain('indisponible');
    expect(client.register).not.toHaveBeenCalled();
  });

  it('affiche une erreur et permet de réessayer après un échec de redirection', async () => {
    await auth.initialize();
    client.register.mockRejectedValueOnce(new Error('navigation failed'));
    await auth.register();
    expect(auth.error()).toContain('création de compte');
    expect(auth.busy()).toBe(false);
    await auth.register();
    expect(auth.error()).toBeNull();
    expect(client.register).toHaveBeenCalledTimes(2);
  });

  it('empêche les redirections concurrentes après plusieurs clics', async () => {
    await auth.initialize();
    let finish!: () => void;
    client.register.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
    const registration = auth.register();
    await auth.register();
    await auth.login();
    expect(auth.busy()).toBe(true);
    expect(client.register).toHaveBeenCalledTimes(1);
    expect(client.login).not.toHaveBeenCalled();
    finish();
    await registration;
    expect(auth.busy()).toBe(false);
  });

  it('récupère le profil au retour de connexion et l’efface à la déconnexion', async () => {
    await auth.initialize();
    client.authenticated = true;
    client.tokenParsed = {sub: 'user-1', name: 'Oumar', email: 'user@example.test'};
    client.onAuthSuccess?.();
    expect(auth.authenticated()).toBe(true);
    expect(auth.userId()).toBe('user-1');
    expect(auth.displayName()).toBe('Oumar');
    expect(auth.email()).toBe('user@example.test');
    client.onAuthLogout?.();
    expect(auth.authenticated()).toBe(false);
    expect(auth.userId()).toBe('');
    expect(auth.email()).toBe('');
  });

  it('ne donne accès au profil qu’après connexion', async () => {
    await auth.initialize();
    await auth.manageAccount();
    expect(client.accountManagement).not.toHaveBeenCalled();
    client.authenticated = true;
    client.onAuthSuccess?.();
    await auth.manageAccount();
    expect(client.accountManagement).toHaveBeenCalledOnce();
  });

  it('ouvre la modification du profil et le changement de mot de passe une fois connecté', async () => {
    await auth.initialize();
    await auth.accountAction('UPDATE_PASSWORD');
    expect(client.login).not.toHaveBeenCalled();
    client.authenticated = true; client.onAuthSuccess?.();
    await auth.accountAction('UPDATE_PASSWORD');
    expect(client.login).toHaveBeenCalledWith({redirectUri: authRedirectUri, action: 'UPDATE_PASSWORD', locale: 'fr'});
    await auth.accountAction('UPDATE_PROFILE');
    expect(client.login).toHaveBeenLastCalledWith({redirectUri: authRedirectUri, action: 'UPDATE_PROFILE', locale: 'fr'});
  });

  it('transmet la langue choisie à la console de compte Keycloak', async () => {
    await auth.initialize();
    expect(auth.accountUrl()).toBeNull();
    client.authenticated = true; client.onAuthSuccess?.();
    client.createAccountUrl.mockReturnValue('http://localhost:8180/realms/adad/account?referrer=adad-mobile');
    localStorage.setItem('adad-language', 'ar');
    expect(new URL(auth.accountUrl()!).searchParams.get('kc_locale')).toBe('ar');
    expect(client.createAccountUrl).toHaveBeenCalledWith({redirectUri: authRedirectUri});
  });

  it('rafraîchit les jetons et efface la session si le rafraîchissement échoue', async () => {
    await auth.initialize();
    client.authenticated = true;
    client.token = 'access-token';
    client.tokenParsed = {sub: 'user-1', email: 'user@example.test'};
    client.onAuthSuccess?.();
    expect(await auth.getAccessToken()).toBe('access-token');
    expect(client.updateToken).toHaveBeenCalledWith(30);
    client.updateToken.mockRejectedValue(new Error('expired'));
    expect(await auth.getAccessToken()).toBeNull();
    expect(client.clearToken).toHaveBeenCalledOnce();
    expect(auth.authenticated()).toBe(false);
    expect(auth.email()).toBe('');
  });
});
