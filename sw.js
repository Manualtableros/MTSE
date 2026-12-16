// =====================================================================
// SERVICE WORKER del Manual EPLAN SYCSA
// Es un "guardia" que vive en el navegador entre tu página e internet.
// Su trabajo: guardar una copia de la página y sus recursos (caché) para
// que, si no hay internet, el navegador los entregue desde esa copia.
// =====================================================================

// Cambia este número cada vez que modifiques index.html para que los
// usuarios reciban la versión nueva (v1 → v2 → v3...).
const VERSION = 'v33';
const CACHE = 'manual-eplan-sycsa-' + VERSION;

// Archivos propios que se guardan al instalar la app.
const ARCHIVOS_LOCALES = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './logo.png'];

// Recursos de internet que la página necesita para verse y funcionar:
// Tailwind (estilos), generador de QR, tipografías y librerías de Firebase.
const RECURSOS_EXTERNOS = [
  'https://cdn.tailwindcss.com',
  'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js',
  'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&display=swap',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js'
];

// Solo se guardan en caché estos sitios externos. Los datos de Firestore y el
// inicio de sesión (googleapis.com) NO se tocan: Firestore ya tiene su propia
// caché sin conexión y el login siempre debe ir directo a internet.
const HOSTS_PERMITIDOS = ['cdn.tailwindcss.com', 'cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'www.gstatic.com', 'images.unsplash.com'];

// ---- 1) INSTALAR: se ejecuta una sola vez al registrar el Service Worker ----
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ARCHIVOS_LOCALES);                       // los propios son obligatorios
    // Los externos son "mejor esfuerzo": si uno falla, la instalación continúa.
    await Promise.allSettled(RECURSOS_EXTERNOS.map(async (url) => {
      try { await cache.add(new Request(url, { mode: 'cors' })); }
      catch (e) { await cache.add(new Request(url, { mode: 'no-cors' })); }
    }));
    await self.skipWaiting();                                    // activar de inmediato
  })());
});

// ---- 2) ACTIVAR: borra cachés de versiones viejas ----
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(nombres.filter(n => n.startsWith('manual-eplan-sycsa-') && n !== CACHE).map(n => caches.delete(n)));
    await self.clients.claim();                                  // controlar las pestañas ya abiertas
  })());
});

// ---- 3) CADA PETICIÓN: primero la copia guardada, luego se actualiza en segundo plano ----
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;                              // solo lecturas
  const url = new URL(req.url);
  const esPropio = url.origin === self.location.origin;
  if (!esPropio && !HOSTS_PERMITIDOS.includes(url.hostname)) return;   // Firestore/Auth: directo a internet
  event.respondWith(responder(event, req));
});

async function responder(event, req) {
  const cache = await caches.open(CACHE);
  let guardado = await cache.match(req, { ignoreSearch: true });
  if (!guardado && req.mode === 'navigate') guardado = await cache.match('./index.html');

  // Intenta bajar la versión más reciente (si hay internet) y la guarda para la próxima vez.
  const desdeRed = fetch(req).then((res) => {
    if (res && (res.ok || res.type === 'opaque')) { cache.put(req, res.clone()).catch(() => {}); }
    return res;
  }).catch(() => null);                                          // sin internet: no pasa nada
  event.waitUntil(desdeRed);

  if (guardado) return guardado;                                 // CON o SIN internet: respuesta inmediata
  const res = await desdeRed;                                    // nunca se guardó: esperar a la red
  return res || new Response('Sin conexión y este recurso aún no se guardó. Ábrelo una vez con internet.',
                             { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
