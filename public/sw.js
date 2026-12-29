// ===================================================================
// CHAIZSTORE PWA SERVICE WORKER
// Enables offline resilience, instant native caching & app installability
// ===================================================================

const CACHE_NAME = 'chaizstore-pwa-v5';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/chaizz.png',
  '/sounds/user-success.wav',
  '/sounds/notice.wav'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        ASSETS_TO_CACHE.map((asset) => cache.add(asset).catch(() => null))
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
            if (key !== CACHE_NAME && !key.startsWith('chaizadmin-pwa-')) {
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
  // Jangan intercept localhost / dev server
  if (self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1') {
    return;
  }
  // Hanya tangani request GET http/https
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Jangan pernah intercept portal khusus Admin (/admin*) agar ChaizAdmin SW berdiri sendiri
  if (
    url.pathname === '/admin' ||
    url.pathname.startsWith('/admin/') ||
    url.pathname.startsWith('/admin-') ||
    url.pathname === '/admin.html'
  ) {
    return;
  }

  // Jangan cache API, socket calls, atau file APK installer
  if (
    url.pathname.startsWith('/api') ||
    url.pathname.startsWith('/socket.io') ||
    url.pathname.endsWith('.apk') ||
    url.port === '3001'
  ) {
    return;
  }

  const fetchReq =
    event.request.mode === 'navigate' || event.request.headers.get('accept')?.includes('text/html')
      ? new Request(event.request, { cache: 'no-store' })
      : event.request;

  event.respondWith(
    fetch(fetchReq)
      .then((networkResponse) => {
        // Cache hasil terbaru secara dinamis jika valid
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(() => {
        // Fallback dari cache saat offline
        return caches.match(event.request).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;
          if (event.request.headers.get('accept')?.includes('text/html')) {
            return caches.match('/index.html');
          }
          return undefined;
        });
      })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/#transaksi';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (!client.url.includes('/admin') && 'focus' in client) {
          if ('navigate' in client && targetUrl) {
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
