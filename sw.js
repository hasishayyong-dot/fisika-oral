// ===== NAIKKAN ANGKA INI setiap kali Anda memperbarui aplikasi (v1 -> v2 -> v3 ...) =====
const CACHE_VERSION = 'v1';
// ========================================================================================
const PREFIX = 'foa-pwa-';
const CACHE = PREFIX + CACHE_VERSION;
// Semua berkas yang dibutuhkan saat offline. Jika menambah berkas baru, daftarkan di sini.
const FILES = [
  './',
  'pwa.js',
  'manifest.json',
  'libs/pdfobject.min.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const base = new URL('./', location).pathname;
  const isPage = req.mode === 'navigate' &&
    [base, base + 'index.html', base + 'login-admin'].includes(url.pathname);
  e.respondWith(
    caches.open(CACHE)
      .then(c => c.match(isPage ? './' : req, { ignoreSearch: true }))
      .then(hit => hit || fetch(req))
  );
});
