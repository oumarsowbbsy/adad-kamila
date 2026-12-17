import {Capacitor} from '@capacitor/core';

/**
 * Adresse du serveur pour l'application installée (Android / iOS), fixée à la compilation :
 *   ADAD_SERVER_URL=https://adad.example.com npm run build:native
 * La version web est servie par le serveur lui-même : elle garde des adresses relatives.
 */
declare const ADAD_SERVER_URL: string | undefined;

/**
 * Origines servies par Capacitor dans l'application installée (Android : https://localhost, iOS : capacitor://localhost).
 * Sans port : le serveur de développement (http://localhost:8100) n'est pas concerné.
 */
export const CAPACITOR_ORIGINS = ['https://localhost', 'http://localhost', 'capacitor://localhost'];

/**
 * Application installée. L'origine Capacitor est aussi prise en compte : si le pont natif n'est pas détecté,
 * le parcours web redirigerait toute la page vers https://localhost/auth/…, que Capacitor sert avec index.html,
 * d'où une boucle de rechargement.
 */
export function detectNativeApp(nativePlatform: boolean, origin: string): boolean {
  return nativePlatform || CAPACITOR_ORIGINS.includes(origin);
}

export const isNativeApp = detectNativeApp(Capacitor.isNativePlatform(), window.location.origin);

const configured = typeof ADAD_SERVER_URL === 'string' ? ADAD_SERVER_URL.trim().replace(/\/+$/, '') : '';

/** Préfixe des appels à l'API : vide sur le web, adresse du serveur dans l'application installée. */
export const serverUrl = isNativeApp ? configured : '';

if (isNativeApp) {
  // Visible dans les journaux Android (Capacitor/Console) ou la console d'Appetize.
  console.info(`[Adad] plateforme=${Capacitor.getPlatform()} pont natif=${Capacitor.isNativePlatform()} serveur=${configured || '(absent : npm run build:native)'}`);
}

/** Schéma de retour de la connexion ouverte dans le navigateur du système (déclaré dans Android et iOS). */
export const nativeAuthCallback = 'com.adad.kamil.mobile://auth/callback';

/**
 * Adresse à recharger après le retour du navigateur : la réponse de Keycloak (fragment) et nos propres
 * paramètres (ex. accountDelete) sont reportés sur l'adresse de l'application. Null si ce n'est pas un retour
 * de connexion (retour de déconnexion, autre lien).
 */
export function nativeCallbackTarget(callbackUrl: string, appUrl: string): string | null {
  if (!callbackUrl.startsWith(nativeAuthCallback)) return null;
  const answer = new URL(callbackUrl);
  if (!answer.hash || answer.hash === '#') return null;
  const target = new URL(appUrl);
  answer.searchParams.forEach((value, key) => target.searchParams.set(key, value));
  target.hash = answer.hash;
  return target.href;
}
