// Service worker: guarda la app en el dispositivo para que funcione sin conexión.
// Al publicar una versión nueva, cambiar VERSION para que los dispositivos la tomen.
const VERSION = 'maderas-roca-v2';
const ARCHIVOS = [
  './', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/barras.js', 'js/cajon.js', 'js/calculo.js', 'js/cotizador.js', 'js/datos.js', 'js/estado.js',
  'js/formato.js', 'js/lista.js', 'js/placas.js', 'js/plano.js', 'js/validador.js',
  'img/logo.png', 'img/logo-blanco.png',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

// Primero la red (para recibir actualizaciones) y, si no hay conexión, lo guardado.
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(request)
      .then((resp) => {
        if (resp && resp.ok) {
          const copia = resp.clone();
          caches.open(VERSION).then((c) => c.put(request, copia));
        }
        return resp;
      })
      .catch(() => caches.match(request, { ignoreSearch: true }).then((r) => r || caches.match('./'))),
  );
});
