const CACHE_NAME = 'ninhxaso-audit-diagnostics-temp-v1';
const ASSETS = ['./', './index.html', './communication.js', './manifest.json', './notification-icon.svg', './notification-badge.svg', './audit-diagnostics.html'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

// Chỉ kích hoạt phiên bản mới sau khi người dùng chủ động nhấn Cập nhật.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'NX_SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const requestUrl = new URL(e.request.url);
  const scopeUrl = new URL(self.registration.scope);
  const appShellUrl = new URL('index.html', scopeUrl);
  const isAppNavigation = e.request.mode === 'navigate' &&
    requestUrl.origin === scopeUrl.origin &&
    (requestUrl.pathname === scopeUrl.pathname ||
      requestUrl.pathname === appShellUrl.pathname);

  if (isAppNavigation) {
    // Deep links retain their query string while reusing the cached app shell
    // when offline (for example, a push notification opened without network).
    e.respondWith(
      caches.match(e.request).then((res) =>
        res || caches.match(appShellUrl.href)
      ).then((res) => res || fetch(e.request))
    );
    return;
  }

  e.respondWith(
    caches.match(e.request).then((res) => res || fetch(e.request))
  );
});

// Chỉ hiển thị thông báo do backend đã xác thực gửi qua Web Push.
// Không đưa nội dung phản ánh riêng tư vào payload thông báo.
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (_) {
    payload = {};
  }

  const title = typeof payload.title === 'string' && payload.title.trim()
    ? payload.title.trim().slice(0, 80)
    : 'Ninh Xá Số';
  const body = typeof payload.body === 'string' && payload.body.trim()
    ? payload.body.trim().slice(0, 180)
    : 'Bạn có thông tin mới từ Tổ dân phố Ninh Xá.';

  // Chỉ chấp nhận đường dẫn nằm trong phạm vi ứng dụng, không cho điều hướng ra ngoài.
  const scopeUrl = new URL(self.registration.scope);
  let targetUrl = scopeUrl.href;
  if (typeof payload.url === 'string') {
    try {
      const candidate = new URL(payload.url, scopeUrl);
      if (candidate.origin === scopeUrl.origin &&
          candidate.pathname.startsWith(scopeUrl.pathname)) {
        targetUrl = candidate.href;
      }
    } catch (_) {
      targetUrl = scopeUrl.href;
    }
  }

  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: new URL('notification-icon.svg', scopeUrl).href,
    badge: new URL('notification-badge.svg', scopeUrl).href,
    data: { url: targetUrl },
    tag: typeof payload.tag === 'string' ? payload.tag.slice(0, 100) : 'ninhxa-update',
    renotify: false
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const scopeUrl = new URL(self.registration.scope);
  let targetUrl = scopeUrl.href;
  const requestedUrl = event.notification.data && event.notification.data.url;

  if (typeof requestedUrl === 'string') {
    try {
      const candidate = new URL(requestedUrl, scopeUrl);
      if (candidate.origin === scopeUrl.origin &&
          candidate.pathname.startsWith(scopeUrl.pathname)) {
        targetUrl = candidate.href;
      }
    } catch (_) {
      targetUrl = scopeUrl.href;
    }
  }

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin !== scopeUrl.origin ||
          !new URL(client.url).pathname.startsWith(scopeUrl.pathname)) continue;
      if ('navigate' in client) await client.navigate(targetUrl);
      return client.focus();
    }
    return self.clients.openWindow(targetUrl);
  })());
});
