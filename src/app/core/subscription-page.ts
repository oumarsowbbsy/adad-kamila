import {Injectable, InjectionToken, inject} from '@angular/core';
import {firstValueFrom, timeout} from 'rxjs';
import {AuthService} from './services/auth.service';
import {SubscriptionApi} from './services/subscription.api';
import {Capacitor} from '@capacitor/core';
import {serverUrl} from './server';

/**
 * Paiement hors de l'application (préparation de la publication iOS, 13/12/2026) : sur iPhone, « S'abonner »
 * ouvre la page d'abonnement du site dans le navigateur. L'abonnement s'y prend avec le même compte ; le statut
 * Premium est ensuite partagé avec l'application. Android et le web gardent le paiement dans l'application.
 */
export function subscribeOutsideApp(platform = Capacitor.getPlatform()): boolean {
  return platform === 'ios';
}

/** Réglage injecté dans les écrans (remplaçable dans les tests). */
export const SUBSCRIBE_OUTSIDE_APP = new InjectionToken<boolean>('SUBSCRIBE_OUTSIDE_APP', {providedIn: 'root', factory: () => subscribeOutsideApp()});

const PARAM = 'abonnement';

/**
 * Page du site qui ouvre directement l'abonnement. Avec le code de l'application connectée, le site affiche le
 * paiement de ce compte sans nouvelle connexion ; sans code (« 1 »), il propose de se connecter.
 */
export function subscriptionPageUrl(code = '1', server = serverUrl): string {
  return `${server}/mobile/?${PARAM}=${encodeURIComponent(code)}`;
}

/** Ouvre la page d'abonnement dans Safari, avec un code à usage unique si l'utilisateur est connecté. */
@Injectable({providedIn: 'root'})
export class SubscriptionPage {
  private readonly api = inject(SubscriptionApi);
  private readonly auth = inject(AuthService);

  async open(): Promise<void> {
    let code = '1';
    if (this.auth.authenticated()) {
      try { code = (await firstValueFrom(this.api.createHandoff().pipe(timeout(10000)))).code || '1'; }
      catch { /* serveur injoignable : le site demandera la connexion */ }
    }
    // Adresse extérieure à l'application : Capacitor la confie au navigateur du système (Safari).
    window.location.assign(subscriptionPageUrl(code));
  }
}

const STASH_KEY = 'adad-subscription-link';

/** Retire le paramètre de l'adresse et renvoie le code, ou null. */
function readParam(location: Location, history: History): string | null {
  const url = new URL(location.href);
  const code = url.searchParams.get(PARAM);
  if (!code) return null;
  url.searchParams.delete(PARAM);
  history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  return code;
}

/**
 * À appeler au démarrage du site, avant la vérification de connexion : celle-ci quitte la page puis y revient
 * sans les paramètres de l'adresse, ce qui perdait le code de l'application. Le code est mis de côté pour l'onglet.
 */
export function stashSubscriptionLink(location: Location = window.location, history: History = window.history,
                                      storage: Storage = sessionStorage): void {
  const code = readParam(location, history);
  if (!code) return;
  try { storage.setItem(STASH_KEY, code); } catch { /* stockage indisponible */ }
}

/** Site ouvert par ce lien : consomme le code (adresse ou mis de côté) et le renvoie (« 1 » sans code). */
export function takeSubscriptionLink(location: Location = window.location, history: History = window.history,
                                     storage: Storage = sessionStorage): string | null {
  const fromUrl = readParam(location, history);
  let stashed: string | null = null;
  try { stashed = storage.getItem(STASH_KEY); storage.removeItem(STASH_KEY); } catch { /* stockage indisponible */ }
  return fromUrl ?? stashed;
}
