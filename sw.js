// غيّر رقم الإصدار عند كل تحديث لملفات التطبيق
const CACHE_NAME = 'sandouq-pwa-v8';
const ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './favicon-64.png'];

self.addEventListener('install', event => {
  self.skipWaiting();
  // كل ملف على حدة: غياب أيقونة لا يمنع حفظ الصفحة نفسها
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.all(ASSETS.map(url => cache.add(url).catch(() => {})))
    )
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function notifyIfChanged(oldRes, newRes) {
  try {
    if (!oldRes) return;
    const [a, b] = await Promise.all([oldRes.clone().text(), newRes.clone().text()]);
    if (a !== b) {
      const clients = await self.clients.matchAll({ type: 'window' });
      clients.forEach(c => c.postMessage({ type: 'UPDATE_READY' }));
    }
  } catch (e) {}
}

// عرض النسخة المحفوظة فوراً ثم تحديثها في الخلفية (لا انتظار للشبكة عند فتح التطبيق)
async function staleWhileRevalidate(request, cacheKey, announce) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(cacheKey);
  const network = fetch(request, { cache: 'no-store' })
    .then(res => {
      if (res && res.ok) {
        cache.put(cacheKey, res.clone());
        if (announce) notifyIfChanged(cached, res);
      }
      return res;
    })
    .catch(() => null);
  if (cached) return cached;
  const fresh = await network;
  return fresh || new Response('لا يوجد اتصال', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // لا نتدخل في طلبات الخادم أو الخطوط الخارجية

  const isHtml = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  if (isHtml) {
    event.respondWith(staleWhileRevalidate(req, './index.html', true));
    return;
  }
  event.respondWith(staleWhileRevalidate(req, req, false));
});

// الضغط على إشعار النظام: افتح التطبيق وانتقل إلى مكان الطلب
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const d = event.notification.data || {};
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if ('focus' in c) {
          c.postMessage({ type: 'NOTIF_CLICK', ntype: d.type || '', ref: d.ref || '' });
          return c.focus();
        }
      }
      const hash = d.type ? '#go=' + d.type + '|' + encodeURIComponent(d.ref || '') : '';
      return self.clients.openWindow('./index.html' + hash);
    })
  );
});
