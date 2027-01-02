// ============================================================
// SERVICE WORKER — PORTAL BINA PRESTASI & EKSKUL AL-ANDALUS
// Strategi: Network-First (selalu ambil versi terbaru jika online,
// otomatis fallback ke cache saat offline)
// ============================================================
const CACHE_NAME = 'binpres-andalus-v2027-01';
const CORE_ASSETS = [
  '/',
  '/index.html',
  '/style.css',
  '/daftar.html',
  '/rapat.html',
  '/rapat-admin.html',
  '/manifest.json',
  '/logo.png'
];

// 1. Install: langsung aktifkan SW baru tanpa menunggu semua tab ditutup
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(CORE_ASSETS.map((url) => cache.add(url)))
    )
  );
});

// 2. Activate: hapus semua cache versi lama & langsung ambil alih halaman
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    ).then(() => self.clients.claim())
  );
});

// 3. Fetch: Network-First untuk file portal sendiri, abaikan API eksternal
self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Abaikan request non-GET (POST presensi, upload foto, Apps Script, dll.)
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Abaikan domain eksternal (Supabase, Google Apps Script, Maps/Nominatim, CDN)
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((networkRes) => {
        if (networkRes && networkRes.status === 200 && networkRes.type === 'basic') {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return networkRes;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('/index.html')))
  );
});
