const CACHE_NAME = 'pak-agan-pos-shell-v5';
const APP_SHELL_ROUTES = [
  '/',
  '/pos',
  '/karyawan',
  '/admin',
  '/manifest.json',
];

function extractStaticAssetsFromHtml(htmlText, baseOrigin) {
  const urls = new Set();
  const regex = /["'](\/_next\/static\/[^"'\s<>]+)["']/g;
  let match;
  while ((match = regex.exec(htmlText)) !== null) {
    urls.add(baseOrigin + match[1]);
  }
  return Array.from(urls);
}

async function cacheRouteAndAssets(cache, routeUrl, baseOrigin) {
  try {
    const res = await fetch(routeUrl, { cache: 'reload' });
    if (res && res.ok) {
      await cache.put(routeUrl, res.clone());
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/html')) {
        const html = await res.clone().text();
        const assetUrls = extractStaticAssetsFromHtml(html, baseOrigin);
        await Promise.allSettled(
          assetUrls.map(async (assetUrl) => {
            try {
              const existing = await cache.match(assetUrl);
              if (existing) return;
              const assetRes = await fetch(assetUrl);
              if (assetRes && assetRes.ok) {
                await cache.put(assetUrl, assetRes);
              }
            } catch {
              // Abaikan aset gagal pre-cache
            }
          })
        );
      }
    }
  } catch {
    // Abaikan jika pre-cache rute tertentu gagal saat instalasi offline
  }
}

async function fetchWithTimeout(request, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const origin = self.location.origin;
      await Promise.allSettled(
        APP_SHELL_ROUTES.map((route) => cacheRouteAndAssets(cache, origin + route, origin))
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Selalu lewati request lintas origin dan endpoint API / D1
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/rest/')) return;

  // Navigasi halaman: Network-First dengan timeout pendek, fallback penuh ke cache offline agar tidak pernah layar putih
  if (request.mode === 'navigate') {
    event.respondWith(
      fetchWithTimeout(request, 4500)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(async (cache) => {
              await cache.put(url.pathname, copy.clone());
              try {
                const html = await copy.text();
                const assets = extractStaticAssetsFromHtml(html, url.origin);
                await Promise.allSettled(
                  assets.map(async (assetUrl) => {
                    const hit = await cache.match(assetUrl);
                    if (!hit) {
                      const aRes = await fetch(assetUrl);
                      if (aRes && aRes.ok) await cache.put(assetUrl, aRes);
                    }
                  })
                );
              } catch {}
            });
            return response;
          }
          // Jika server mengembalikan 5xx/429 (mis. Cloudflare penuh), utamakan cache lokal bila ada
          return caches.match(url.pathname).then((cached) => cached || response);
        })
        .catch(async () => {
          return (
            (await caches.match(url.pathname)) ||
            (await caches.match(request)) ||
            (await caches.match('/pos')) ||
            (await caches.match('/')) ||
            Response.error()
          );
        })
    );
    return;
  }

  // Request Next.js App Router RSC (? _rsc=...): cache-fallback saat offline
  if (url.searchParams.has('_rsc') || request.headers.get('rsc')) {
    event.respondWith(
      fetchWithTimeout(request, 3500)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          return cached || Response.error();
        })
    );
    return;
  }

  // Aset statis Next.js (_next/static, ikon, manifest, gambar lokal): Cache-First
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname === '/manifest.json' ||
    url.pathname === '/favicon.ico' ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.webp') ||
    url.pathname.endsWith('.woff2')
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
  }
});
