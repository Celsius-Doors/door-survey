// Keeps the app working with no signal. Bump VERSION whenever any file changes.
const VERSION = 'survey-v21';
// Catalogues saved for offline use live in their own cache, kept across app updates.
const CATS = 'catalogues-v1';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'config.js', 'forms.js', 'pdf.js', 'form-pdf.js', 'catalogues.js', 'websites.json', 'lib/pdfjs/pdf.min.mjs', 'lib/pdfjs/pdf.worker.min.mjs', 'logo.jpg', 'logo.png',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== CATS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Network first (so updates arrive when online), cache when offline.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (/\/(catalogues|manuals)\/[^/]+\.pdf$/i.test(new URL(e.request.url).pathname)) { e.respondWith(catalogue(e.request)); return; }
  // no-cache: always check GitHub for a newer file instead of using the browser's 10-minute copy.
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});

// Catalogue PDFs: from the offline copy if one was saved (answering page-by-page range requests), else from the network.
async function catalogue(req) {
  const cached = await (await caches.open(CATS)).match(req.url);
  if (!cached) return fetch(req);
  const range = req.headers.get('range');
  if (!range) return cached;
  const blob = await cached.blob(), size = blob.size;
  const m = /bytes=(\d*)-(\d*)/.exec(range);
  let start = m && m[1] ? +m[1] : 0, end = m && m[2] ? +m[2] : size - 1;
  if (m && !m[1] && m[2]) { start = size - +m[2]; end = size - 1; }
  end = Math.min(end, size - 1);
  return new Response(blob.slice(start, end + 1), { status: 206, headers: {
    'Content-Type': 'application/pdf', 'Accept-Ranges': 'bytes',
    'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) } });
}
