// 電波がなくても開けるようにする。しまってある分をすぐ出し、新しい分は裏で取っておく
const V = 'deepreader-v59';
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/store.js', 'js/pdf.js', 'js/calm.js', 'js/jpg-worker.js', 'js/reader.js', 'js/menu.js', 'js/log.js', 'js/ear.js', 'js/along.js', 'js/split.js', 'js/pick.js', 'js/isbn.js', 'js/chap.js', 'js/ask.js', 'js/ahead.js', 'js/trailer.js', 'js/nudge.js', 'js/booklist.js', 'js/mp3-worker.js', 'vendor/lame/lamejs.js', 'js/ocr.js', 'js/ocr-core.js', 'js/ocr-worker.js', 'vendor/ort/ort.wasm.bundle.min.mjs', 'manifest.webmanifest', 'img/shelf-s.jpg', 'img/shelf-m.jpg', 'img/shelf-l.jpg', 'img/shelf-top.jpg', 'vendor/supabase.js', 'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs', 'icons/icon-180.png', '/motion/motion.css', '/motion/motion.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => Promise.all(FILES.map(f => c.add(new Request(f, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => (x.startsWith('deepbook-') || x.startsWith('deepreader-')) && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || /\/ocr\/[^/]+$/.test(u.pathname)) return;   // 文字認識のデータは js/ocr-worker.js が自分でしまう
  const hit = () => caches.open(V).then(c => c.match(e.request, { ignoreSearch: true }));
  const net = () => fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; });
  if (u.pathname.includes('/vendor/')) return e.respondWith(hit().then(r => r || net()));
  // しまってある分をすぐ出して、新しい分は裏で取っておく（開くのを通信で待たせない）。新しい版は、V を上げると届いた後に入れ替わる
  const fresh = net(); e.waitUntil(fresh.catch(() => {})); e.respondWith(hit().then(r => r || fresh));
});
// 買い物の前のお知らせ（関数 deepbook-nudge から届く）
self.addEventListener('push', e => {
  let d = {}; try { d = e.data?.json() ?? {}; } catch {}
  e.waitUntil(self.registration.showNotification(d.title || '本の続きを読みませんか', { body: d.body || '', tag: 'nudge', renotify: true, icon: 'icons/icon-192.png', data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = e.notification.data?.url || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { const c = cs.find(x => 'focus' in x); if (!c) return self.clients.openWindow(url); c.postMessage({ open: url }); return c.focus(); }));
});
