/* SIAMS RB Service Worker — Web Push notifications + asset c cache v17 (upgraded HTML/CSS PDF templates) */
const CACHE_NAME = 'siams-sf-v17';
const ASSETS = ['/', '/sf-coldroom.jpg', '/sf-hvac.jpg', '/sf-repair.jpg', '/siams-logo.png', '/notification-icon-192.png', '/badge-96.png'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(ASSETS)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.url.includes('/api/')) return;
  event.respondWith(caches.match(event.request).then(r => r || fetch(event.request)));
});

self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { try { payload = { body: event.data ? event.data.text() : '' }; } catch { payload = {}; } }
  const title = payload.title || 'SIAMS RB Notification';
  const options = {
    body: payload.body || 'You have a new SIAMS RB update.',
    icon: payload.icon || '/notification-icon-192.png',
    badge: payload.badge || '/badge-96.png',
    tag: payload.tag || 'siams-notification',
    renotify: true,
    timestamp: Date.now(),
    data: { url: payload.url || '/staff' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/staff';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (let i = 0; i < clients.length; i++) {
        const client = clients[i];
        if ('focus' in client) { try { client.navigate(target); } catch (e) {} return client.focus(); }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
      return undefined;
    })
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const sub = await self.registration.pushManager.subscribe(event.oldSubscription ? event.oldSubscription.options : { userVisibleOnly: true });
        await fetch('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: sub.toJSON(), userAgent: navigator.userAgent }) });
      } catch (e) {}
    })()
  );
});
