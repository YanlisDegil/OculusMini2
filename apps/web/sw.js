/**
 * Oculus Mini 2 — Service Worker (§089, OM-013/014).
 * Kabuk sürümlü önbellek + vendor (model) çalışma anı önbelleği.
 * Model dosyaları ilk başarılı indirmede önbelleğe girer; "çevrimdışı hazır"
 * durumu UI'da ancak model gerçekten yüklendiğinde gösterilir.
 */
const SHELL_CACHE = 'oculus-mini-2-shell-v13';
const VENDOR_CACHE = 'oculus-mini-2-vendor-v1';

const SHELL_FILES = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './v2-enhance.js',
  './icon.svg',
  './src/adapters.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  '../packages/core/src/index.js',
  '../packages/core/src/config.js',
  '../packages/core/src/errors.js',
  '../packages/core/src/labels-tr.js',
  '../packages/core/src/detection.js',
  '../packages/core/src/yolo-postprocess.js',
  '../packages/core/src/tracker.js',
  '../packages/core/src/scheduler.js',
  '../packages/core/src/memory.js',
  '../packages/core/src/intent.js',
  '../packages/core/src/face.js',
  '../packages/core/src/consent.js',
  '../packages/core/src/pairing.js',
  '../packages/core/src/cloudgate.js',
  '../packages/core/src/crypto.js',
  '../packages/core/src/redact.js',
  '../packages/core/src/rate-limit.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => ![SHELL_CACHE, VENDOR_CACHE].includes(k)).map((k) => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;

  // Model dosyaları: önce önbellek, yoksa ağdan al ve sakla
  if (url.pathname.includes('/vendor/')) {
    event.respondWith(
      caches.open(VENDOR_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        const res = await fetch(event.request);
        if (res.ok) cache.put(event.request, res.clone());
        return res;
      }),
    );
    return;
  }

  // Navigasyon: ağ öncelikli, çevrimdışıysa önbellekteki kabuk
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(() => caches.match('./index.html')),
    );
    return;
  }

  // Kabuk dosyaları: önce önbellek, sonra ağ
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request)).catch(() => caches.match('./index.html')),
  );
});
