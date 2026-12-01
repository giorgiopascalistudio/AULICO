/* Aulico — service worker delle notifiche push.
 * Riceve i messaggi cifrati dal servizio push del dispositivo (inviati dal Worker o dal cron)
 * e mostra la notifica anche ad app chiusa. Tocco sulla notifica → apre Aulico sulla pagina giusta.
 * Niente cache offline: il sito resta sempre quello pubblicato. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

const SCOPE = self.registration.scope; // es. https://…/AULICO/

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { title: 'Aulico', body: event.data ? event.data.text() : '' }; }
  const title = data.title || 'Aulico';
  const link = typeof data.link === 'string' && data.link.startsWith('#') ? data.link : '#dashboard';
  event.waitUntil((async () => {
    // Se Aulico è aperto e in primo piano la notifica c'è già nella campanella: niente doppione.
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.some((w) => w.focused && w.visibilityState === 'visible')) return;
    await self.registration.showNotification(title, {
      body: data.body || '',
      icon: SCOPE + 'icon-192.png',
      badge: SCOPE + 'badge-96.png',
      tag: data.tag || undefined,
      data: { link },
    });
    if (self.navigator && 'setAppBadge' in self.navigator) {
      try { await self.navigator.setAppBadge(); } catch (e) { /* non supportato */ }
    }
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = SCOPE + (event.notification.data && event.notification.data.link ? event.notification.data.link : '');
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(SCOPE)) {
        await w.focus();
        try { await w.navigate(target); } catch (e) { /* stessa pagina: basta il focus */ }
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});
