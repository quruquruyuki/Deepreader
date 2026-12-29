// 電波がなくても開けるようにする。アプリ本体はネット優先、ライブラリは端末の保存分を優先
const V = 'deepreader-v30';
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/store.js', 'js/pdf.js', 'js/reader.js', 'js/menu.js', 'js/log.js', 'js/ear.js', 'js/along.js', 'js/pick.js', 'js/isbn.js', 'js/chap.js', 'js/ask.js', 'js/ahead.js', 'js/trailer.js', 'js/mp3-worker.js', 'vendor/lame/lamejs.js', 'js/ocr.js', 'js/ocr-core.js', 'js/ocr-worker.js', 'vendor/ort/ort.wasm.bundle.min.mjs', 'manifest.webmanifest', 'img/shelf-s.jpg', 'img/shelf-m.jpg', 'img/shelf-l.jpg', 'vendor/supabase.js', 'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs', 'icons/icon-180.png', '/motion/motion.css', '/motion/motion.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => {})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => (x.startsWith('deepbook-') || x.startsWith('deepreader-')) && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || /\/ocr\/[^/]+$/.test(u.pathname)) return;   // 文字認識のデータは js/ocr-worker.js が自分でしまう
  const hit = () => caches.open(V).then(c => c.match(e.request, { ignoreSearch: true }));
  const net = () => fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; });
  if (u.pathname.includes('/vendor/')) return e.respondWith(hit().then(r => r || net()));
  const slow = new Promise(ok => setTimeout(ok, 2500)).then(hit);   // 電波が弱いときは待ちすぎない
  e.respondWith(Promise.race([net(), slow.then(r => r || net())]).catch(() => hit().then(r => r || Response.error())));
});
