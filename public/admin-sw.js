// ===================================================================
// CHAIZADMIN PWA SERVICE WORKER (Scoped to /admin)
// Dedicated mobile Admin application caching & notification handling
// ===================================================================

const ADMIN_CACHE_NAME = 'chaizadmin-pwa-v6';
const ADMIN_ASSETS_TO_CACHE = [
  '/admin',
  '/admin.html',
  '/admin-manifest.json',
  '/admin-icon-192.png',
  '/admin-icon-512.png',
  '/chaizz.png',
  '/sounds/notice.wav',
  '/sounds/user-success.wav',
  '/sounds/admin-order.wav',
  '/sounds/rejected.wav'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(ADMIN_CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        ADMIN_ASSETS_TO_CACHE.map((asset) => cache.add(asset).catch(() => null))
      );
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        return Promise.all(
          keys.map((key) => {
            if (key.startsWith('chaizadmin-pwa-') && key !== ADMIN_CACHE_NAME) {
              return caches.delete(key);
            }
            return null;
          })
        );
      })
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  // Jangan intercept localhost saat mode pengembangan agar HMR selalu segar
  if (self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1') {
    return;
  }
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/socket.io') || url.pathname.endsWith('.apk')) {
    return;
  }

  const fetchReq =
    event.request.mode === 'navigate' || event.request.headers.get('accept')?.includes('text/html')
      ? new Request(event.request, { cache: 'no-store' })
      : event.request;

  event.respondWith(
    fetch(fetchReq)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseToCache = networkResponse.clone();
          caches.open(ADMIN_CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(() => {
        return caches.match(event.request).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;
          if (event.request.headers.get('accept')?.includes('text/html')) {
            return caches.match('/admin').then((fallback) => fallback || caches.match('/admin.html'));
          }
          return undefined;
        });
      })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/admin';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes('/admin') && 'focus' in client) {
          if ('navigate' in client && targetUrl !== '/admin') {
            client.navigate(targetUrl).catch(() => {});
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
