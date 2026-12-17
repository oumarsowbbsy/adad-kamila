import {Injectable, OnDestroy, computed, effect, inject, signal, untracked} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Capacitor} from '@capacitor/core';
import {PushNotifications} from '@capacitor/push-notifications';
import {firstValueFrom, timeout} from 'rxjs';
import {AuthService} from './auth.service';
import {LanguageService} from './language.service';
import type {Language} from './account.api';

export interface AnnouncementText {title: string; body: string;}
export interface Announcement {id: string; fr: AnnouncementText; en: AnnouncementText; ar: AnnouncementText; link: string | null; level: 'INFO' | 'IMPORTANT'; startsAt: string;}
interface PushConfig {webAvailable: boolean; androidAvailable: boolean; iosAvailable: boolean; webPublicKey: string;}

/** Préférence de l'installation, lue aussi par NotificationsStore pour ne pas couper le jeton natif à la déconnexion. */
/**
 * Service worker des notifications web, publié à côté de l'application (sous /mobile/ en production) :
 * à la racine du site, l'adresse renvoie la page du back-office et l'enregistrement échoue.
 */
export function pushWorkerUrl(): string { return new URL('adad-push-sw.js', document.baseURI).href; }
export function pushWorkerScope(): string { return new URL('./', document.baseURI).href; }

export const ANNOUNCEMENT_PUSH_KEY = 'adad-announcements-push';
/** Posé quand Android/iOS a délivré un jeton push : sans Firebase configuré, PushNotifications.unregister() fait planter l'application. */
export const NATIVE_PUSH_KEY = 'adad-native-push-registered';
export function markNativePushRegistered(registered: boolean) {
  try { if (registered) localStorage.setItem(NATIVE_PUSH_KEY, '1'); else localStorage.removeItem(NATIVE_PUSH_KEY); } catch { /* stockage indisponible */ }
}
export function nativePushRegistered() { try { return localStorage.getItem(NATIVE_PUSH_KEY) === '1'; } catch { return false; } }
const DISMISSED_KEY = 'adad-announcements-dismissed';
/** Posé quand la proposition des notifications a été faite une fois sur cette installation. */
const PUSH_OFFER_KEY = 'adad-push-offered';
const INSTALLATION_KEY = 'adad-push-installation';
export const ANNOUNCEMENT_ANDROID_CHANNEL = 'adad-announcements';
const ID = /^[0-9a-f-]{36}$/i;

/** Texte dans la langue de l'application ; le titre et le texte manquants sont pris en français, chacun séparément. */
export function localized(announcement: Announcement, language: Language): AnnouncementText {
  const text = announcement[language];
  return {title: text?.title?.trim() || announcement.fr.title, body: text?.body?.trim() || announcement.fr.body};
}

/** Lien d'annonce : écran de l'application (« /tab/trouver », « /settings ») ou page web https. */
export type AnnouncementTarget = {kind: 'tab'; tab: string} | {kind: 'settings'} | {kind: 'web'; url: string} | null;
export function announcementTarget(link: string | null | undefined): AnnouncementTarget {
  if (!link) return null;
  const tab = /^\/tab\/([a-z]+)$/.exec(link);
  if (tab) return {kind: 'tab', tab: tab[1]};
  if (link === '/settings') return {kind: 'settings'};
  try { return new URL(link).protocol === 'https:' ? {kind: 'web', url: link} : null; } catch { return null; }
}

/** Morceau du texte d'une annonce : texte simple, ou adresse web écrite dans le texte (rendue cliquable). */
export type AnnouncementSegment = {text: string; url?: string};
const WEB_ADDRESS = /\b(?:https:\/\/|www\.)[^\s<>"']+/gi;
/** Repère les adresses « https://… » ou « www.… » du texte ; la ponctuation finale reste du texte. */
export function announcementSegments(body: string): AnnouncementSegment[] {
  const segments: AnnouncementSegment[] = [];
  let last = 0;
  for (const match of body.matchAll(WEB_ADDRESS)) {
    let address = match[0];
    while (/[.,;:!?)\]»]$/.test(address)) address = address.slice(0, -1);
    const start = match.index!, url = address.toLowerCase().startsWith('www.') ? 'https://' + address : address;
    if (announcementTarget(url)?.kind !== 'web' || address.length < 5) continue;
    if (start > last) segments.push({text: body.slice(last, start)});
    segments.push({text: address, url});
    last = start + address.length;
  }
  if (last < body.length) segments.push({text: body.slice(last)});
  return segments;
}

/** Identifiants d'annonces déjà fermées sur cet appareil (les plus récents, 100 au plus). */
export function parseDismissed(raw: string | null): string[] {
  try {
    const value = JSON.parse(raw ?? '[]');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string' && ID.test(id)).slice(-100) : [];
  } catch { return []; }
}

function read(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
function write(key: string, value: string | null) { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* Stockage indisponible. */ } }

/**
 * Annonces de l'équipe : bandeau à l'ouverture de l'application (visiteurs compris), et notifications push
 * pour les installations qui les ont acceptées. Indépendant des notifications personnelles du compte.
 */
@Injectable({providedIn: 'root'})
export class AnnouncementsStore implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  readonly i18n = inject(LanguageService);
  private readonly base = '/api/v1/announcements';

  readonly items = signal<Announcement[]>([]);
  private readonly dismissed = signal<string[]>(parseDismissed(read(DISMISSED_KEY)));
  /** Annonces encore à montrer dans le bandeau. */
  readonly visible = computed(() => this.items().filter(item => !this.dismissed().includes(item.id)));
  /** Annonce ouverte depuis une notification : affichée en premier, même si elle avait été fermée. */
  readonly focused = signal<string | null>(null);
  readonly pushEnabled = signal(read(ANNOUNCEMENT_PUSH_KEY) === '1');
  readonly pushBusy = signal(false);
  readonly pushMessage = signal('');
  private loadedAt = 0;
  private syncTimer?: ReturnType<typeof setTimeout>;

  private readonly onVisibility = () => { if (document.visibilityState === 'visible' && Date.now() - this.loadedAt > 5 * 60_000) void this.load(); };
  private readonly onWorkerMessage = (event: MessageEvent) => { if (event.data?.type === 'ADAD_ANNOUNCEMENT_OPEN') void this.focus(event.data.id); };

  constructor() {
    const pending = new URL(window.location.href).searchParams.get('announcement');
    if (pending && ID.test(pending)) {
      const url = new URL(window.location.href); url.searchParams.delete('announcement'); window.history.replaceState(null, '', url);
      this.focused.set(pending);
    }
    // Le public visé dépend du compte connecté ; la langue des push dépend de celle de l'application.
    effect(() => {
      this.auth.authenticated(); this.auth.userId(); this.i18n.language();
      untracked(() => { void this.load(); this.scheduleSync(); });
    });
    document.addEventListener('visibilitychange', this.onVisibility);
    // Dès le démarrage : une application ouverte en touchant une notification d'annonce doit l'afficher.
    if (Capacitor.isNativePlatform()) void this.nativeListeners();
    if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', this.onWorkerMessage);
  }

  async load() {
    try {
      const items = await firstValueFrom(this.http.get<Announcement[]>(this.base).pipe(timeout(10000)));
      this.items.set(items); this.loadedAt = Date.now();
    } catch { /* Le bandeau est facultatif : on garde la dernière liste connue. */ }
  }

  text(announcement: Announcement) { return localized(announcement, this.i18n.language()); }

  dismiss(id: string) {
    if (this.focused() === id) this.focused.set(null);
    const next = [...this.dismissed().filter(value => value !== id), id].slice(-100);
    this.dismissed.set(next); write(DISMISSED_KEY, JSON.stringify(next));
  }

  /** Ouvre une annonce reçue en notification. */
  async focus(id: string) {
    if (!ID.test(id ?? '')) return;
    this.dismissed.update(list => list.filter(value => value !== id));
    this.focused.set(id);
    if (!this.items().some(item => item.id === id)) await this.load();
  }

  // ------------------------------------------------------------------ push

  async enablePush() {
    if (this.pushBusy()) return;
    this.pushBusy.set(true); this.pushMessage.set('');
    try {
      const config = await firstValueFrom(this.http.get<PushConfig>(`${this.base}/push-config`).pipe(timeout(10000)));
      const registered = await this.subscribe(config, true);
      if (registered) { this.pushEnabled.set(true); write(ANNOUNCEMENT_PUSH_KEY, '1'); this.pushMessage.set('Vous recevrez les annonces en notification sur cet appareil.'); }
    } catch {
      this.pushMessage.set('Impossible d’activer les notifications. Vérifiez les autorisations de votre appareil.');
    } finally { this.pushBusy.set(false); }
  }

  /**
   * Application installée : la proposition des annonces en notification n'est faite qu'une fois, et seulement si le
   * service push est configuré et que le système peut encore afficher sa demande d'autorisation.
   */
  async shouldOfferPush(): Promise<boolean> {
    if (!Capacitor.isNativePlatform() || this.pushEnabled() || read(PUSH_OFFER_KEY)) return false;
    try {
      const config = await firstValueFrom(this.http.get<PushConfig>(`${this.base}/push-config`).pipe(timeout(10000)));
      if (!(Capacitor.getPlatform() === 'ios' ? config.iosAvailable : config.androidAvailable)) return false;
      if ((await PushNotifications.checkPermissions()).receive === 'denied') { this.markPushOffered(); return false; }
      return true;
    } catch { return false; }
  }

  markPushOffered() { write(PUSH_OFFER_KEY, '1'); }

  async disablePush() {
    if (this.pushBusy()) return;
    this.pushBusy.set(true); this.pushMessage.set('');
    this.pushEnabled.set(false); write(ANNOUNCEMENT_PUSH_KEY, null);
    try {
      await this.workerState(false);
      await firstValueFrom(this.http.post(`${this.base}/devices/remove`, {platform: this.platform(), installationSecret: this.installationSecret()}).pipe(timeout(10000)));
      this.pushMessage.set('Les annonces ne seront plus envoyées en notification sur cet appareil.');
    } catch {
      this.pushMessage.set('Désactivation enregistrée sur cet appareil ; le serveur sera mis à jour à la prochaine connexion.');
    } finally { this.pushBusy.set(false); }
  }

  /** Après une connexion, une déconnexion ou un changement de langue : met à jour l'inscription sans rien demander. */
  private scheduleSync() {
    if (!this.pushEnabled()) return;
    clearTimeout(this.syncTimer);
    // Laisse NotificationsStore terminer sa propre (dés)inscription avant de redemander le jeton natif.
    this.syncTimer = setTimeout(async () => {
      try {
        const config = await firstValueFrom(this.http.get<PushConfig>(`${this.base}/push-config`).pipe(timeout(10000)));
        await this.subscribe(config, false);
      } catch { /* Nouvelle tentative au prochain changement. */ }
    }, 1500);
  }

  private platform(): 'WEB' | 'ANDROID' | 'IOS' {
    return Capacitor.isNativePlatform() ? (Capacitor.getPlatform() === 'ios' ? 'IOS' : 'ANDROID') : 'WEB';
  }

  /** Demande l'autorisation (si prompt), obtient le jeton ou l'abonnement et l'enregistre. */
  private async subscribe(config: PushConfig, prompt: boolean): Promise<boolean> {
    if (Capacitor.isNativePlatform()) {
      if (!(Capacitor.getPlatform() === 'ios' ? config.iosAvailable : config.androidAvailable)) {
        if (prompt) this.pushMessage.set('Le service push doit être configuré par l’administrateur.');
        return false;
      }
      let permission = await PushNotifications.checkPermissions();
      if (prompt && permission.receive === 'prompt') permission = await PushNotifications.requestPermissions();
      if (permission.receive !== 'granted') { if (prompt) throw new Error('denied'); return false; }
      const token = await this.nativeToken();
      await this.register({address: token});
      return true;
    }
    if (!config.webAvailable) { if (prompt) this.pushMessage.set('Le service push doit être configuré par l’administrateur.'); return false; }
    if (!window.isSecureContext || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      if (prompt) this.pushMessage.set('Les notifications push ne sont pas disponibles sur cet appareil.');
      return false;
    }
    const permission = prompt ? await Notification.requestPermission() : Notification.permission;
    if (permission !== 'granted') { if (prompt) throw new Error('denied'); return false; }
    const registration = await navigator.serviceWorker.register(pushWorkerUrl(), {scope: pushWorkerScope()});
    await navigator.serviceWorker.ready;
    const key = Uint8Array.from(atob(config.webPublicKey.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    let subscription = await registration.pushManager.getSubscription();
    if (subscription?.options.applicationServerKey && new Uint8Array(subscription.options.applicationServerKey).join() !== key.join()) { await subscription.unsubscribe(); subscription = null; }
    subscription ??= await registration.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: key});
    const data = subscription.toJSON();
    await this.register({address: data.endpoint, p256dh: data.keys?.['p256dh'], auth: data.keys?.['auth']});
    await this.workerState(true);
    return true;
  }

  private nativeToken(): Promise<string> {
    return new Promise<string>(async (resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), 15000);
      const done = await PushNotifications.addListener('registration', token => { clearTimeout(timer); markNativePushRegistered(true); void done.remove(); void failed.remove(); resolve(token.value); });
      const failed = await PushNotifications.addListener('registrationError', () => { clearTimeout(timer); void done.remove(); void failed.remove(); reject(new Error('registration')); });
      if (Capacitor.getPlatform() === 'android') await PushNotifications.createChannel({id: ANNOUNCEMENT_ANDROID_CHANNEL, name: 'Annonces', importance: 3});
      await PushNotifications.register();
    });
  }

  private async nativeListeners() {
    try {
      await PushNotifications.addListener('pushNotificationActionPerformed', action => { const id = action.notification.data?.announcement; if (id) void this.focus(id); });
      await PushNotifications.addListener('pushNotificationReceived', notification => { if (notification.data?.announcement) void this.load(); });
    } catch { /* Plugin indisponible : le bandeau fonctionne sans push. */ }
  }

  private async register(body: {address?: string; p256dh?: string; auth?: string}) {
    await firstValueFrom(this.http.post(`${this.base}/devices`, {
      ...body, platform: this.platform(), installationSecret: this.installationSecret(), language: this.i18n.language()
    }).pipe(timeout(15000)));
  }

  /** Le service worker web n'affiche les annonces que si l'installation les a acceptées. */
  private async workerState(enabled: boolean) {
    if (Capacitor.isNativePlatform() || !('serviceWorker' in navigator)) return;
    const registration = await navigator.serviceWorker.getRegistration(pushWorkerScope());
    registration?.active?.postMessage({type: 'ADAD_ANNOUNCEMENTS', enabled});
  }

  private installationSecret() {
    let secret = read(INSTALLATION_KEY);
    if (!secret) {
      secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
      write(INSTALLATION_KEY, secret);
    }
    return secret;
  }

  ngOnDestroy() {
    clearTimeout(this.syncTimer);
    document.removeEventListener('visibilitychange', this.onVisibility);
    if ('serviceWorker' in navigator) navigator.serviceWorker.removeEventListener('message', this.onWorkerMessage);
  }
}
