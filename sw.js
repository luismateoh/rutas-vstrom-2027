// Red primero y copia local si no hay señal. El fondo del mapa no se guarda.
const CAJA = 'rutas-v3';
const BASE = ['./', 'app.css', 'app.js', 'leaflet/leaflet.js', 'leaflet/leaflet.css', 'leaflet/images/layers.png', 'leaflet/images/layers-2x.png', 'manifest.webmanifest', 'icono-192.png', 'hoja.json', 'fuentes.json', 'datos/indice.json', 'datos/todas.json'];
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CAJA); await c.addAll(BASE.map(u => new Request(u, { cache: 'reload' })));
  const ids = (await (await c.match('datos/indice.json')).json()).map(r => r.id);
  await Promise.allSettled(ids.map(i => c.add(`datos/${i}.json`)));
  self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== CAJA) await caches.delete(k); await clients.claim() })()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const clave = e.request.mode === 'navigate' ? new URL('./', location).href : e.request;
  e.respondWith((async () => {
    const c = await caches.open(CAJA), local = c.match(clave);
    const red = fetch(e.request).then(r => { if (r.ok) c.put(clave, r.clone()); return r });
    red.catch(() => {});
    const lento = new Promise(r => setTimeout(r, 4000)).then(() => local).then(x => x || red);   // con señal mala no se queda esperando
    try { return await Promise.race([red, lento]) } catch { return (await local) || Response.error() }
  })());
});
