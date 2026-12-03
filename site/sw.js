// Service worker: shows the Worker's push notifications ({ title, body, url }) and opens the
// account when one is tapped. It doesn't cache anything (no offline mode).

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const message = event.data ? event.data.json() : { title: 'Lista zakupów', body: '', url: '/' };
  event.waitUntil(
    self.registration.showNotification(message.title, { body: message.body, data: { url: message.url }, icon: 'icon-192.png' }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url ?? '/';
  event.waitUntil(
    (async () => {
      for (const client of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) {
        try {
          await client.focus();
          await client.navigate(url);
          return;
        } catch {
          // Not ours to steer (e.g. not controlled yet): open a new window instead.
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
