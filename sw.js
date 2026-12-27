'use strict';

/**
 * OrtaNokta Servis Çalışanı (Service Worker)
 * - Uygulamanın çekirdek kabuğunu (index.html, manifest.json) çevrimdışı kullanım için önbelleğe alır.
 * - Dış kaynaklı canlı harita, OSRM rota, OpenStreetMap ve Firebase/Supabase isteklerine dokunmaz.
 */

const CACHE_NAME = 'ortanokta-shell-v2';
const CORE_FILES = ['./', './index.html', './manifest.json'];

// Kurulum: Çekirdek dosyaları tek tek önbelleğe al (biri erişilemezse kurulum bozulmasın)
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          CORE_FILES.map((fileUrl) =>
            cache.add(fileUrl).catch(() => null)
          )
        )
      )
      .catch(() => null)
  );
  // Yeni sürümü beklemeden hemen etkinleştir
  self.skipWaiting();
});

// Etkinleştirme: Eski önbellek sürümlerini temizle ve açık sekmeleri devral
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
      .catch(() => null)
  );
});

// İstek yakalama: Sadece aynı kaynaktan (origin) gelen GET isteklerini ağ-öncelikli yönet
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (!request || request.method !== 'GET') return;

  let parsedUrl;
  try {
    parsedUrl = new URL(request.url);
  } catch (_) {
    return;
  }

  // HTTP/HTTPS dışındaki istekleri ve başka alan adlarını (harita, OSM, OSRM vb.) doğrudan ağa bırak
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') return;
  if (parsedUrl.origin !== self.location.origin) return;

  // Servis çalışanının kendi güncelleme kontrolü her zaman ağdan gelsin
  if (parsedUrl.pathname.endsWith('/sw.js')) return;

  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME)
            .then((cache) => cache.put(request, responseClone))
            .catch(() => null);
        }
        return networkResponse;
      })
      .catch(() =>
        caches.match(request).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;
          // İnternet yokken sayfa açılıyorsa önbellekteki ana uygulamayı döndür
          if (request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return Response.error();
        })
      )
  );
});