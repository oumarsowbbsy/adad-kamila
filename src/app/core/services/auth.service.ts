import { Injectable, signal } from '@angular/core';
import Keycloak from 'keycloak-js';
import {App} from '@capacitor/app';
import {Browser} from '@capacitor/browser';
import {authConfig, authRedirectUri} from '../auth.config';
import {isNativeApp, nativeAuthCallback, nativeCallbackTarget, serverUrl} from '../server';

/** Jetons de l'application installée : la session du navigateur système n'est pas partagée avec la WebView. */
const NATIVE_SESSION = 'adad-native-session';
interface NativeSession { token: string; refreshToken: string; idToken?: string; }

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly logoutCallbacks: (() => Promise<void>)[] = [];
  beforeLogout(callback: () => Promise<void>): void { this.logoutCallbacks.push(callback); }
  private locale(): string { try { return localStorage.getItem('adad-language') ?? 'fr'; } catch { return 'fr'; } }
  readonly authenticated = signal(false);
  readonly userId = signal('');
  readonly displayName = signal('');
  readonly email = signal('');
  /** Rôle ADMIN du realm : seul accès à la version web (WebAccessGateComponent). */
  readonly admin = signal(false);
  readonly available = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  private readonly redirectUri = authRedirectUri;
  private readonly keycloak = new Keycloak(authConfig);

  async initialize(): Promise<void> {
    this.keycloak.onAuthSuccess = () => this.updateSession();
    this.keycloak.onAuthLogout = () => {
      // Hors connexion, la session enregistrée est gardée pour être rafraîchie au retour du réseau.
      if (isNativeApp && navigator.onLine) this.writeNativeSession(null);
      this.clearSession();
    };
    this.keycloak.onAuthRefreshSuccess = () => this.updateSession();
    this.keycloak.onAuthRefreshError = () => this.keycloak.clearToken();
    this.keycloak.onTokenExpired = () => {
      void this.keycloak.updateToken(30).catch(() => this.keycloak.clearToken());
    };

    if (isNativeApp) { await this.initializeNative(); return; }

    try {
      await this.keycloak.init({
        onLoad: 'check-sso',
        pkceMethod: 'S256',
        checkLoginIframe: false,
        scope: 'openid profile email',
        redirectUri: this.redirectUri
      });

      this.available.set(true);
      this.updateSession();
    } catch {
      this.clearSession();
      this.error.set('La connexion au compte est indisponible. Vous pouvez continuer en mode invité.');
    }
  }

  /**
   * Application installée : la connexion s'ouvre dans le navigateur du système (Google refuse les WebView)
   * et revient par le schéma com.adad.kamil.mobile. Le retour recharge l'application avec les paramètres
   * de la réponse, que keycloak-js vérifie (state, nonce, PKCE) avant d'échanger le code.
   */
  private async initializeNative(): Promise<void> {
    if (!serverUrl) {
      this.error.set('La connexion au compte est indisponible. Vous pouvez continuer en mode invité.');
      console.error('ADAD_SERVER_URL absent : application compilée sans adresse de serveur (npm run build:native).');
      return;
    }
    await App.addListener('appUrlOpen', ({url}) => this.handleNativeCallback(url));
    const callback = /[#&](state|code|error)=/.test(window.location.hash);
    const saved = callback ? null : this.readNativeSession();
    try {
      await this.keycloak.init({
        pkceMethod: 'S256',
        checkLoginIframe: false,
        // Session « offline » : elle ne dépend pas de la session SSO (30 min d'inactivité, 10 h au plus)
        // et reste valable tant que l'application est ouverte avant le délai d'inactivité offline du realm.
        scope: 'openid profile email offline_access',
        redirectUri: nativeAuthCallback,
        ...(saved ?? {})
      });
      this.updateSession();
    } catch {
      // Jeton de rafraîchissement expiré ou révoqué : on repart en invité, sauf hors connexion.
      if (navigator.onLine) { this.writeNativeSession(null); this.keycloak.clearToken(); }
      this.clearSession();
    }
    this.available.set(true);
  }

  private async handleNativeCallback(url: string): Promise<void> {
    if (!url.startsWith(nativeAuthCallback)) return;
    try { await Browser.close(); } catch { /* Android ferme l'onglet lui-même. */ }
    let target = nativeCallbackTarget(url, this.redirectUri);
    if (target && readDeletionPending()) {
      const withFlag = new URL(target); withFlag.searchParams.set('accountDelete', '1'); target = withFlag.href;
    }
    writeDeletionPending(false);
    if (target) window.location.replace(target); // sinon : retour de déconnexion
  }

  private async openInBrowser(url: string | Promise<string>): Promise<void> {
    await Browser.open({url: await url, presentationStyle: 'popover'});
  }

  private readNativeSession(): NativeSession | null {
    try {
      const session = JSON.parse(localStorage.getItem(NATIVE_SESSION) ?? 'null') as NativeSession | null;
      return session?.token && session.refreshToken ? session : null;
    } catch { return null; }
  }

  private writeNativeSession(session: NativeSession | null): void {
    try {
      if (session) localStorage.setItem(NATIVE_SESSION, JSON.stringify(session));
      else localStorage.removeItem(NATIVE_SESSION);
    } catch { /* stockage indisponible : la session durera le temps de l'ouverture */ }
  }

  async register(): Promise<void> {
    if (isNativeApp) {
      await this.redirect(() => this.openInBrowser(this.keycloak.createRegisterUrl({redirectUri: nativeAuthCallback, locale: this.locale()})),
        'Impossible d’ouvrir la page de création de compte.');
      return;
    }
    await this.redirect(
      () => this.keycloak.register({redirectUri: this.redirectUri, locale: this.locale()}),
      'Impossible d’ouvrir la page de création de compte.'
    );
  }

  async login(): Promise<void> {
    if (isNativeApp) {
      await this.redirect(() => this.openInBrowser(this.keycloak.createLoginUrl({redirectUri: nativeAuthCallback, locale: this.locale()})),
        'Impossible d’ouvrir la page de connexion.');
      return;
    }
    await this.redirect(
      () => this.keycloak.login({redirectUri: this.redirectUri, locale: this.locale()}),
      'Impossible d’ouvrir la page de connexion.'
    );
  }

  /**
   * Modification du profil ou du mot de passe dans l'écran Keycloak (action « kc_action »), puis retour dans
   * l'application avec une session à jour (nom affiché compris).
   */
  async accountAction(action: 'UPDATE_PROFILE' | 'UPDATE_PASSWORD'): Promise<void> {
    if (!this.authenticated()) return;
    const failure = action === 'UPDATE_PROFILE' ? 'Impossible d’ouvrir la modification du profil.' : 'Impossible d’ouvrir le changement de mot de passe.';
    if (isNativeApp) {
      await this.redirect(() => this.openInBrowser(this.keycloak.createLoginUrl({redirectUri: nativeAuthCallback, action, locale: this.locale()})), failure);
      return;
    }
    await this.redirect(() => this.keycloak.login({redirectUri: this.redirectUri, action, locale: this.locale()}), failure);
  }

  async manageAccount(): Promise<void> {
    if (!this.authenticated()) return;
    if (isNativeApp) {
      const target = new URL(this.keycloak.createAccountUrl({redirectUri: nativeAuthCallback}));
      target.searchParams.set('kc_locale', this.locale());
      await this.redirect(() => this.openInBrowser(target.href), 'Impossible d’ouvrir votre profil.');
      return;
    }
    await this.redirect(() => this.keycloak.accountManagement(), 'Impossible d’ouvrir votre profil.');
  }

  /** Lien direct vers la console de compte (web). L'application installée passe par {@link manageAccount}. */
  readonly native = isNativeApp;
  accountUrl(): string | null {
    if (isNativeApp || !this.authenticated() || !this.available()) return null;
    const target = new URL(this.keycloak.createAccountUrl({redirectUri: this.redirectUri}));
    target.searchParams.set('kc_locale', this.locale());
    return target.href;
  }

  async reauthenticateForDeletion(): Promise<void> {
    if (!this.authenticated()) return;
    if (isNativeApp) {
      // Dans l'application installée, keycloak-js (adaptateur Cordova) remplace toujours l'adresse de retour par
      // nativeAuthCallback : « ?accountDelete=1 » serait perdu. On garde donc l'intention sur l'appareil.
      writeDeletionPending(true);
      await this.redirect(() => this.openInBrowser(this.keycloak.createLoginUrl({
        redirectUri: nativeAuthCallback, prompt: 'login', maxAge: 0, locale: this.locale()
      })), 'Impossible de confirmer votre identité.');
      return;
    }
    const target = new URL(this.redirectUri);
    target.searchParams.set('accountDelete', '1');
    await this.redirect(() => this.keycloak.login({redirectUri: target.href, prompt: 'login', maxAge: 0, locale: this.locale()}),
      'Impossible de confirmer votre identité.');
  }

  finishAccountDeletion(): void {
    this.writeNativeSession(null); this.keycloak.clearToken(); this.clearSession();
    window.location.replace(this.redirectUri);
  }

  private async redirect(action: () => Promise<void>, failure: string): Promise<void> {
    if (this.busy()) return;
    if (!this.available()) {
      this.error.set('Le service de compte est indisponible. Vous pouvez continuer en mode invité.');
      return;
    }
    this.error.set(null);
    this.busy.set(true);
    try {
      await action();
    } catch {
      this.error.set(failure);
    } finally {
      this.busy.set(false);
    }
  }

  async logout(): Promise<void> {
    this.error.set(null);

    try {
      await Promise.allSettled(this.logoutCallbacks.map(callback => callback()));
      if (isNativeApp) {
        // La session du navigateur système est fermée aussi, sinon la connexion suivante reprendrait ce compte.
        const url = this.keycloak.createLogoutUrl({redirectUri: nativeAuthCallback});
        // La déconnexion du navigateur ne ferme pas la session offline : le jeton est révoqué explicitement.
        await this.revokeRefreshToken(this.keycloak.refreshToken);
        this.writeNativeSession(null); this.keycloak.clearToken(); this.clearSession();
        await this.openInBrowser(url);
        return;
      }
      await this.keycloak.logout({ redirectUri: this.redirectUri });
    } catch {
      this.error.set('La déconnexion a échoué. Veuillez réessayer.');
    }
  }

  private async revokeRefreshToken(token: string | undefined): Promise<void> {
    if (!token) return;
    try {
      await fetch(`${authConfig.url}/realms/${authConfig.realm}/protocol/openid-connect/revoke`, {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: new URLSearchParams({token, token_type_hint: 'refresh_token', client_id: authConfig.clientId})
      });
    } catch { /* hors connexion : le jeton local est effacé et la session expirera d'elle-même */ }
  }

  private updateSession(): void {
    if (isNativeApp && this.keycloak.authenticated && this.keycloak.token && this.keycloak.refreshToken)
      this.writeNativeSession({token: this.keycloak.token, refreshToken: this.keycloak.refreshToken, idToken: this.keycloak.idToken});
    this.userId.set(this.keycloak.tokenParsed?.sub ?? '');
    this.authenticated.set(this.keycloak.authenticated === true);
    this.displayName.set(this.keycloak.tokenParsed?.['name'] ?? this.keycloak.tokenParsed?.['preferred_username'] ?? '');
    this.email.set(this.keycloak.tokenParsed?.['email'] ?? '');
    this.admin.set(this.keycloak.authenticated === true && (this.keycloak.tokenParsed?.realm_access?.roles ?? []).includes('ADMIN'));
  }

  private clearSession(): void {
    this.userId.set('');
    this.authenticated.set(false);
    this.displayName.set('');
    this.email.set('');
    this.admin.set(false);
  }

  async getAccessToken(): Promise<string | null> {
    if (!this.keycloak.authenticated) {
      return null;
    }

    try {
      await this.keycloak.updateToken(30);
      return this.keycloak.token ?? null;
    } catch {
      this.keycloak.clearToken();
      this.clearSession();
      return null;
    }
  }
}

/** Suppression de compte en attente de la nouvelle connexion (application installée), valable 15 minutes. */
const DELETION_PENDING = 'adad-account-delete-pending';
function writeDeletionPending(pending: boolean): void {
  try { if (pending) localStorage.setItem(DELETION_PENDING, String(Date.now())); else localStorage.removeItem(DELETION_PENDING); } catch { /* stockage indisponible */ }
}
function readDeletionPending(): boolean {
  try { const at = Number(localStorage.getItem(DELETION_PENDING)); return at > 0 && Date.now() - at < 15 * 60_000; } catch { return false; }
}
