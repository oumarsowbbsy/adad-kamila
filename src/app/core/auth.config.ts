import { environment } from '../../environments/environment';
import { isNativeApp, serverUrl } from './server';

export const authConfig = {
  // L'application installée ouvre Keycloak sur le serveur configuré, avec son propre client (redirection par schéma).
  url: isNativeApp ? `${serverUrl}/auth`
    : environment.production ? `${window.location.origin}/auth` : 'http://localhost:8180',
  realm: 'adad',
  clientId: isNativeApp ? 'adad-mobile' : environment.production ? 'adad-mobile-web' : 'adad-mobile'
};

export const authRedirectUri = new URL(document.baseURI).href;
