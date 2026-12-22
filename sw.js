const CACHE = 'drone-academy-v111';
const VIDEO_CACHE = 'drone-academy-videos-v1';

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE && key !== VIDEO_CACHE)
          .map(key => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

async function videoResponse(request) {
  const cache = await caches.open(VIDEO_CACHE);
  const cached = await cache.match(request.url);
  const range = request.headers.get('range');

  if (cached && range) {
    const blob = await cached.clone().blob();
    const match = /bytes=(\d+)-(\d*)/.exec(range);
    if (match) {
      const start = Number(match[1]);
      const end = match[2] ? Math.min(Number(match[2]), blob.size - 1) : blob.size - 1;
      return new Response(blob.slice(start, end + 1), {
        status: 206,
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Range': `bytes ${start}-${end}/${blob.size}`,
          'Content-Length': String(end - start + 1),
          'Accept-Ranges': 'bytes'
        }
      });
    }
  }
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok && response.status === 200) {
    cache.put(request.url, response.clone());
  }
  return response;
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Video dimostrativi: prima dalla memoria offline, altrimenti dalla rete
  // (e poi salvati per le prossime consultazioni senza connessione).
  if (url.pathname.includes('/videos/') && url.pathname.endsWith('.mp4')) {
    event.respondWith(videoResponse(event.request));
    return;
  }

  // Pagina principale: prova la rete per ricevere gli aggiornamenti,
  // ma senza connessione usa la copia salvata.
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put('./index.html', copy));
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then(cached => {
      const network = fetch(event.request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then(cache => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
