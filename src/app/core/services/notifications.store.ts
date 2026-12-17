import {Injectable, OnDestroy, effect, inject, signal, untracked} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Capacitor} from '@capacitor/core';
import {PushNotifications} from '@capacitor/push-notifications';
import {firstValueFrom, timeout} from 'rxjs';
import {AuthService} from './auth.service';
import {ANNOUNCEMENT_PUSH_KEY, markNativePushRegistered, nativePushRegistered, pushWorkerScope, pushWorkerUrl} from './announcements.store';

function announcementPushEnabled() { try { return localStorage.getItem(ANNOUNCEMENT_PUSH_KEY) === '1'; } catch { return false; } }

export interface UserNotification {id: string; kind: 'CONTRIBUTION' | 'REPORT' | 'SUPPORT' | 'SUBSCRIPTION'; objectId: string; event: string; status: string; createdAt: string; readAt: string | null;}
interface Preferences {emailEnabled: boolean; pushEnabled: boolean; revision: number;}
interface Settings {preferences: Preferences; emailAvailable: boolean; webAvailable: boolean; androidAvailable: boolean; iosAvailable: boolean; webPublicKey: string;}

@Injectable({providedIn: 'root'})
export class NotificationsStore implements OnDestroy {
  private readonly http = inject(HttpClient); private readonly auth = inject(AuthService);
  readonly settings = signal<Settings | null>(null); readonly items = signal<UserNotification[]>([]);
  readonly busy = signal(false); readonly error = signal(''); readonly notice = signal('');
  readonly opened = signal<UserNotification | null>(null); readonly deviceEnabled = signal(false);
  readonly hasMore = signal(false);
  readonly unreadCount = signal(0); readonly unreadOnly = signal(false); readonly actionBusy = signal(false);
  private counterRequest = 0; private readEpoch = 0; private readonly refreshTimer: ReturnType<typeof setInterval>;
  private readonly base = '/api/v1/notifications'; private owner = ''; private deviceId = ''; private nativeReady = false;
  private registration?: ServiceWorkerRegistration; private generation = 0;
  private readonly onFocus = () => { if (this.auth.authenticated()) { void this.load(); void this.restorePush(); } };
  private readonly onVisibility = () => { if (document.visibilityState === 'visible') { void this.refreshUnread(); void this.restorePush(); } };
  private readonly onWorkerMessage = (event: MessageEvent) => {
    if (event.data?.type === 'ADAD_NOTIFICATION_OPEN') void this.open(event.data.id);
    if (event.data?.type === 'ADAD_NOTIFICATION_REFRESH') { void this.refreshUnread(); }
  };
  constructor() {
    const pending = new URL(window.location.href).searchParams.get('notification');
    if (pending && /^[0-9a-f-]{36}$/i.test(pending)) this.pending(pending);
    this.auth.beforeLogout(() => this.disconnect());
    effect(() => { const owner = this.auth.userId(), authenticated = this.auth.authenticated(); this.auth.email(); untracked(() => {
      ++this.generation; ++this.counterRequest; ++this.readEpoch; this.owner = authenticated ? owner : ''; this.settings.set(null); this.items.set([]); this.hasMore.set(false); this.unreadCount.set(0); this.unreadOnly.set(false); this.actionBusy.set(false); this.opened.set(null); this.error.set(''); this.busy.set(false);
      if (this.owner) void this.initialize(); else void this.disconnect();
    }); });
    window.addEventListener('focus', this.onFocus);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.refreshTimer = setInterval(() => { if (document.visibilityState === 'visible') void this.refreshUnread(); }, 30000);
    if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', this.onWorkerMessage);
  }
  private current(owner: string) { return !!owner && owner === this.owner && this.auth.authenticated(); }
  private async initialize() {
    await this.pauseWeb();
    await this.load();
    if (!this.owner) return;
    const id = this.pending() ?? new URL(window.location.href).searchParams.get('notification');
    if (id) { const url = new URL(window.location.href); url.searchParams.delete('notification'); window.history.replaceState(null, '', url); this.pending(null); await this.open(id); }
    // Restore existing consent only; browser/OS permission prompts require an explicit button press.
    await this.restorePush();
  }
  /**
   * Inscrit l'appareil pour les notifications du compte dès que l'autorisation du système est accordée, sans attendre
   * une nouvelle connexion : autorisation donnée après coup (annonces, réglages Android) ou inscription perdue.
   * Sinon les notifications n'arrivent que dans l'application, à l'ouverture.
   */
  private restoring = false;
  async restorePush() {
    if (this.restoring || this.deviceEnabled() || !this.owner || !this.settings()?.preferences.pushEnabled) return;
    this.restoring = true;
    try {
      if (Capacitor.isNativePlatform()) { if ((await PushNotifications.checkPermissions()).receive === 'granted') await this.activate(false); }
      else if ('Notification' in window && Notification.permission === 'granted') await this.activate(false);
    } catch { } finally { this.restoring = false; }
  }
  async load(more = false) {
    const owner = this.owner, generation = this.generation; if (!owner || this.busy()) return;
    const readEpoch = this.readEpoch;
    const params: Record<string, string> = {unreadOnly: String(this.unreadOnly())};
    if (more && this.items().length) params['before'] = this.items().at(-1)!.id;
    this.busy.set(true); this.error.set('');
    try {
      const [settings, items] = await Promise.all([firstValueFrom(this.http.get<Settings>(`${this.base}/settings`).pipe(timeout(15000))), firstValueFrom(this.http.get<UserNotification[]>(this.base, {params}).pipe(timeout(15000)))]);
      if (this.current(owner) && generation === this.generation && readEpoch === this.readEpoch) { this.settings.set(settings); this.items.set(more ? [...this.items(), ...items] : items); this.hasMore.set(items.length === 20); }
      await this.refreshUnread();
    } catch { if (this.current(owner) && generation === this.generation) this.error.set('Impossible de charger les notifications.'); }
    finally { if (this.current(owner) && generation === this.generation) { this.busy.set(false); if (readEpoch !== this.readEpoch) void this.load(); } }
  }
  async refreshUnread() {
    const owner = this.owner, generation = this.generation, request = ++this.counterRequest;
    if (!owner) return;
    try {
      const summary = await firstValueFrom(this.http.get<{unreadCount: number}>(`${this.base}/summary`).pipe(timeout(10000)));
      if (this.current(owner) && generation === this.generation && request === this.counterRequest) this.unreadCount.set(summary.unreadCount);
    } catch { /* Keep the last known count; opening the inbox exposes connection errors. */ }
  }
  async filterUnread(unreadOnly: boolean) {
    if (this.busy() || this.actionBusy()) return;
    this.unreadOnly.set(unreadOnly); this.items.set([]); this.hasMore.set(false); await this.load();
  }
  private async read(id: string, owner: string, generation: number) {
    await firstValueFrom(this.http.post(`${this.base}/${id}/read`, {}).pipe(timeout(10000)));
    if (!this.current(owner) || generation !== this.generation) return;
    ++this.readEpoch; ++this.counterRequest;
    this.items.update(items => this.unreadOnly() ? items.filter(item => item.id !== id) : items.map(item => item.id === id ? {...item, readAt: item.readAt ?? new Date().toISOString()} : item));
    await this.refreshUnread();
  }
  async markRead(id: string) {
    const owner = this.owner, generation = this.generation; if (!owner || this.actionBusy()) return;
    this.actionBusy.set(true); this.error.set('');
    try { await this.read(id, owner, generation); if (this.current(owner) && generation === this.generation && this.unreadOnly()) await this.load(); }
    catch { if (this.current(owner) && generation === this.generation) this.error.set('Impossible de marquer les notifications comme lues.'); }
    finally { if (this.current(owner) && generation === this.generation) this.actionBusy.set(false); }
  }
  async markAllRead() {
    const owner = this.owner, generation = this.generation; if (!owner || this.actionBusy()) return;
    this.actionBusy.set(true); this.error.set('');
    try {
      const result = await firstValueFrom(this.http.post<{unreadCount: number}>(`${this.base}/read-all`, {}).pipe(timeout(10000)));
      if (this.current(owner) && generation === this.generation) { ++this.readEpoch; ++this.counterRequest; this.unreadCount.set(result.unreadCount); await this.load(); await this.refreshUnread(); }
    } catch { if (this.current(owner) && generation === this.generation) this.error.set('Impossible de marquer les notifications comme lues.'); }
    finally { if (this.current(owner) && generation === this.generation) this.actionBusy.set(false); }
  }
  /**
   * Cloche ouverte : toutes les notifications sont considérées comme vues et le badge disparaît.
   * La liste affichée garde leur état « non lue » pour cette ouverture, afin de repérer les nouveautés.
   */
  async markSeen() {
    const owner = this.owner, generation = this.generation; if (!owner || this.unreadCount() === 0) return;
    ++this.counterRequest; this.unreadCount.set(0);
    try { await firstValueFrom(this.http.post(`${this.base}/read-all`, {}).pipe(timeout(10000))); }
    catch { if (this.current(owner) && generation === this.generation) await this.refreshUnread(); }
  }
  async preferences(emailEnabled: boolean, pushEnabled: boolean) {
    const settings = this.settings(), owner = this.owner; if (!settings || this.busy()) return;
    this.busy.set(true); this.error.set(''); this.notice.set('');
    try {
      const preferences = await firstValueFrom(this.http.put<Preferences>(`${this.base}/settings`, {...settings.preferences, emailEnabled, pushEnabled}));
      if (this.current(owner)) { this.settings.set({...settings, preferences}); if (!pushEnabled) await this.disconnect(); this.notice.set('Préférences de notification enregistrées.'); }
    } catch { if (this.current(owner)) this.error.set('Impossible de modifier les notifications. Actualisez la page.'); }
    finally { if (this.current(owner)) this.busy.set(false); }
  }
  async activate(prompt = true) {
    const owner = this.owner, settings = this.settings(); if (!owner || !settings?.preferences.pushEnabled) return;
    try {
      if (Capacitor.isNativePlatform()) {
        if (!(Capacitor.getPlatform() === 'ios' ? settings.iosAvailable : settings.androidAvailable)) { if (prompt) this.notice.set('Le service push doit être configuré par l’administrateur.'); return; }
        let permission = await PushNotifications.checkPermissions(); if (prompt && permission.receive === 'prompt') permission = await PushNotifications.requestPermissions();
        if (permission.receive !== 'granted') throw new Error();
        if (!this.nativeReady) {
          await PushNotifications.addListener('registration', token => { markNativePushRegistered(true); if (this.owner) void this.register({platform: Capacitor.getPlatform() === 'ios' ? 'IOS' : 'ANDROID', address: token.value}, this.owner).catch(() => this.error.set('Impossible d’activer les notifications push.')); });
          await PushNotifications.addListener('registrationError', () => this.error.set('Impossible d’activer les notifications push.'));
          await PushNotifications.addListener('pushNotificationActionPerformed', action => { void this.open(action.notification.data?.id); });
          await PushNotifications.addListener('pushNotificationReceived', () => { void this.load(); });
          if (Capacitor.getPlatform() === 'android') await PushNotifications.createChannel({id: 'adad-status', name: 'Adad Kamila', importance: 3});
          this.nativeReady = true;
        }
        await PushNotifications.register();
      } else {
        if (!settings.webAvailable) { if (prompt) this.notice.set('Le service push doit être configuré par l’administrateur.'); return; }
        if (!window.isSecureContext || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { this.notice.set('Les notifications push ne sont pas disponibles sur cet appareil.'); return; }
        const permission = prompt ? await Notification.requestPermission() : Notification.permission;
        if (permission !== 'granted') throw new Error();
        this.registration = await navigator.serviceWorker.register(pushWorkerUrl(), {scope: pushWorkerScope()});
        await navigator.serviceWorker.ready;
        let subscription = await this.registration.pushManager.getSubscription();
        const bytes = Uint8Array.from(atob(settings.webPublicKey.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
        if (subscription?.options.applicationServerKey && new Uint8Array(subscription.options.applicationServerKey).join() !== bytes.join()) { await subscription.unsubscribe(); subscription = null; }
        if (!subscription && !prompt) return;
        subscription ??= await this.registration.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: bytes});
        const data = subscription.toJSON();
        await this.register({platform: 'WEB', address: data.endpoint, p256dh: data.keys?.['p256dh'], auth: data.keys?.['auth']}, owner);
        if (this.current(owner)) this.registration.active?.postMessage({type: 'ADAD_PUSH_SESSION', active: true, recipient: await this.recipient(owner)});
      }
    } catch { if (this.current(owner)) this.error.set('Impossible d’activer les notifications push. Vérifiez les autorisations de votre appareil.'); }
  }
  private installationSecret() { let secret = localStorage.getItem('adad-push-installation'); if (!secret) { secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join(''); localStorage.setItem('adad-push-installation', secret); } return secret; }
  private async register(body: object, owner: string) {
    if (!this.current(owner)) return;
    const result = await firstValueFrom(this.http.post<{id: string}>(`${this.base}/devices`, {...body, installationSecret: this.installationSecret()}));
    if (this.current(owner)) { this.deviceId = result.id; this.deviceEnabled.set(true); this.notice.set('Notifications push activées sur cet appareil.'); }
  }
  private async recipient(owner: string) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(owner))), value => value.toString(16).padStart(2, '0')).join(''); }
  private async pauseWeb() {
    if (!('serviceWorker' in navigator)) return;
    const registration = this.registration ?? await navigator.serviceWorker.getRegistration(pushWorkerScope());
    registration?.active?.postMessage({type: 'ADAD_PUSH_SESSION', active: false});
    for (const notification of await registration?.getNotifications() ?? []) notification.close();
  }
  async disconnect() {
    await this.pauseWeb();
    // Si l'installation reçoit les annonces, le jeton natif reste valide : seule l'inscription du compte est retirée.
    // unregister() n'est appelé que si un jeton a réellement été obtenu : sans Firebase, l'appel fait planter l'application Android.
    if (Capacitor.isNativePlatform()) {
      try { if (!announcementPushEnabled() && nativePushRegistered()) { await PushNotifications.unregister(); markNativePushRegistered(false); } } catch { }
      try { await PushNotifications.removeAllDeliveredNotifications(); } catch { }
    }
    if (this.deviceId && this.auth.authenticated()) { try { await firstValueFrom(this.http.delete(`${this.base}/devices/${this.deviceId}`).pipe(timeout(5000))); } catch { } }
    this.deviceId = ''; this.deviceEnabled.set(false);
  }
  async open(id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id ?? '')) return false;
    if (!this.owner) { this.pending(id); return false; }
    if (this.actionBusy()) return false;
    const owner = this.owner, generation = this.generation; this.actionBusy.set(true); this.error.set('');
    try {
      const event = await firstValueFrom(this.http.get<UserNotification>(`${this.base}/${id}`).pipe(timeout(10000)));
      if (!this.current(owner) || generation !== this.generation) return false;
      if (!event.readAt) await this.read(id, owner, generation); else await this.refreshUnread();
      if (!this.current(owner) || generation !== this.generation) return false;
      this.opened.set(event); return true;
    } catch { if (this.current(owner) && generation === this.generation) this.error.set('Cette notification n’est plus disponible.'); return false; }
    finally { if (this.current(owner) && generation === this.generation) this.actionBusy.set(false); }
  }
  ngOnDestroy() { clearInterval(this.refreshTimer); window.removeEventListener('focus', this.onFocus); document.removeEventListener('visibilitychange', this.onVisibility); if ('serviceWorker' in navigator) navigator.serviceWorker.removeEventListener('message', this.onWorkerMessage); }
  private pendingId: string | null = null;
  private pending(value?: string | null): string | null {
    try {
      if (value === undefined) return sessionStorage.getItem('adad-notification-open') ?? this.pendingId;
      this.pendingId = value; if (value) sessionStorage.setItem('adad-notification-open', value); else sessionStorage.removeItem('adad-notification-open');
    } catch { if (value !== undefined) this.pendingId = value; }
    return this.pendingId;
  }
}
