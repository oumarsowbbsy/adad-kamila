import {detectNativeApp, nativeCallbackTarget} from './server';

describe('nativeCallbackTarget', () => {
  const app = 'https://localhost/';

  it('reporte la réponse de Keycloak sur l’adresse de l’application', () => {
    expect(nativeCallbackTarget('com.adad.kamil.mobile://auth/callback#state=s1&session_state=x&code=c1', app))
      .toBe('https://localhost/#state=s1&session_state=x&code=c1');
  });

  it('conserve les paramètres de l’application (confirmation de suppression)', () => {
    expect(nativeCallbackTarget('com.adad.kamil.mobile://auth/callback?accountDelete=1#state=s2&code=c2', app))
      .toBe('https://localhost/?accountDelete=1#state=s2&code=c2');
  });

  it('ignore un retour de déconnexion et les autres liens', () => {
    expect(nativeCallbackTarget('com.adad.kamil.mobile://auth/callback', app)).toBeNull();
    expect(nativeCallbackTarget('https://evil.example/#state=s&code=c', app)).toBeNull();
  });
});

describe('detectNativeApp', () => {
  it('recognises the installed app by its Capacitor origin even without the native bridge', () => {
    expect(detectNativeApp(false, 'https://localhost')).toBe(true);
    expect(detectNativeApp(false, 'capacitor://localhost')).toBe(true);
    expect(detectNativeApp(true, 'https://localhost')).toBe(true);
  });
  it('keeps the web flow for the server and the development server', () => {
    expect(detectNativeApp(false, 'https://157.173.192.71:8500')).toBe(false);
    expect(detectNativeApp(false, 'http://localhost:8100')).toBe(false);
  });
});
