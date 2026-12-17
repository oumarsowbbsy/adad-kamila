/* Notification worker; never caches application pages, API responses or authentication tokens. */
const stateCache = 'adad-push-session-v1';
const stateKey = new URL('/__adad_push_session__', self.location.origin).href;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
const announcementsKey = new URL('/__adad_announcements__', self.location.origin).href;
self.addEventListener('message', event => {
  if (event.data?.type === 'ADAD_ANNOUNCEMENTS') {
    event.waitUntil(caches.open(stateCache).then(cache => cache.put(announcementsKey, new Response(JSON.stringify({enabled: event.data.enabled === true})))));
    return;
  }
  if (event.data?.type !== 'ADAD_PUSH_SESSION') return;
  event.waitUntil(caches.open(stateCache).then(cache => cache.put(stateKey, new Response(JSON.stringify({active: event.data.active === true, recipient: event.data.recipient ?? ''})))));
});
self.addEventListener('push', event => event.waitUntil((async () => {
  const cache = await caches.open(stateCache);
  const payload = event.data ? event.data.json() : {};
  // Annonce générale : affichée si l'installation l'a acceptée, avec ou sans compte connecté.
  if (payload.announcement) {
    const stored = await cache.match(announcementsKey);
    if (!stored || !(await stored.json()).enabled || !/^[0-9a-f-]{36}$/i.test(payload.announcement)) return;
    await self.registration.showNotification(payload.title, {body: payload.body, tag: 'adad-announcement-' + payload.announcement, data: {announcement: payload.announcement}});
    return;
  }
  const response = await cache.match(stateKey);
  const state = response ? await response.json() : {};
  if (!state.active || !event.data) return;
  if (!payload.id || payload.recipient !== state.recipient) return;
  await self.registration.showNotification(payload.title, {body: payload.body, tag: 'adad-' + payload.id, renotify: false, data: {id: payload.id}});
  for (const client of await self.clients.matchAll({type: 'window', includeUncontrolled: true})) client.postMessage({type: 'ADAD_NOTIFICATION_REFRESH'});
})()));
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const announcement = event.notification.data?.announcement;
  if (/^[0-9a-f-]{36}$/i.test(announcement ?? '')) {
    event.waitUntil((async () => {
      const windows = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
      const client = windows.find(window => window.url.startsWith(self.registration.scope));
      if (client) { client.postMessage({type: 'ADAD_ANNOUNCEMENT_OPEN', id: announcement}); await client.focus(); }
      else await self.clients.openWindow(self.registration.scope + '?announcement=' + encodeURIComponent(announcement));
    })());
    return;
  }
  const id = event.notification.data?.id;
  if (!/^[0-9a-f-]{36}$/i.test(id ?? '')) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    const client = windows.find(window => window.url.startsWith(self.registration.scope));
    if (client) { client.postMessage({type: 'ADAD_NOTIFICATION_OPEN', id}); await client.focus(); }
    else await self.clients.openWindow(self.registration.scope + '?notification=' + encodeURIComponent(id));
  })());
});
