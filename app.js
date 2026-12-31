const $ = s => document.querySelector(s);
const nodo = (t, p = {}, ...h) => { const e = Object.assign(document.createElement(t), p); e.append(...h.filter(x => x != null && x !== '' && x !== false)); return e };
const icono = n => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS(s.namespaceURI, 'use'); u.setAttribute('href', '#i-' + n); s.setAttribute('class', 'ico'); s.setAttribute('aria-hidden', 'true'); s.append(u); return s };
const plano = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const json = async u => { const r = await fetch(u); if (!r.ok) throw Error(u); return r.json() };
const COLOR = { p: '#1864ab', d: '#e8590c', x: '#c2255c' };
const ext = { target: '_blank', rel: 'noopener' };
const quieto = matchMedia('(prefers-reduced-motion:reduce)').matches;
let rutas = [], porId = {}, fuentes = {}, lineas = {}, vistas = [], actual = null;

// ---- filtros y lista ----
const maxDif = r => Math.max(0, ...(r.dif.match(/\d+/g) || []).map(Number));
const conAlerta = r => r.alerta && !/^Sin noticias/.test(r.alerta);
const FILTROS = [
  ['OFF', 'tipo', r => r.tipo === 'OFF'], ['Mixta', 'tipo', r => r.tipo === 'MIXTA'], ['ON', 'tipo', r => r.tipo === 'ON'],
  ['Medio día', 'dias', r => r.dura === 'Medio día'], ['1 día', 'dias', r => /^1/.test(r.dura)], ['2 días', 'dias', r => /2/.test(r.dura)], ['3 días o más', 'dias', r => /[3-9]/.test(r.dura)],
  ['Dificultad hasta 3', 'dif', r => r.dif && maxDif(r) <= 3], ['Dificultad 4 o 5', 'dif', r => maxDif(r) >= 4],
  ['Sin hacer', 'hecha', r => r.estado !== 'si'], ['Sin alertas', 'alerta', r => !conAlerta(r)],
];
const activos = new Set(JSON.parse(sessionStorage.filtros || '[]'));
const guardar = () => { sessionStorage.filtros = JSON.stringify([...activos]); listar(true) };
const limpiar = () => { activos.clear(); $('#buscar').value = ''; guardar() };
FILTROS.forEach(([n, g], i) => $('#filtros').append(nodo('button', { textContent: n, onclick() {
  const estaba = activos.has(i);
  FILTROS.forEach((f, j) => f[1] === g && activos.delete(j));
  if (!estaba) activos.add(i);
  guardar();
} })));
$('#quitar').onclick = limpiar;

const partir = n => { const i = n.indexOf(': '); return i < 0 ? [n, ''] : [n.slice(0, i), n.slice(i + 2)] };
const enlace = id => '?r=' + id;
const km = r => r.km ? r.km + ' km' : r.trazoKm + ' km trazados';
// Se calcula del trazado, con salida a las 7: 25 % más por ir en grupo y paradas de 1 h (medio día) o 2,5 h (día completo).
const llegada = h => 7 + h * 1.25 + (h <= 4.8 ? 1 : 2.5);
const hora = h => { const m = Math.round(h * 2) / 2, e = Math.floor(m); return `${(e + 11) % 12 + 1}${m % 1 ? ':30' : ''} ${e < 12 ? 'a. m.' : 'p. m.'}` };
const duracion = r => { const j = r.jornadas; if (!j) return r.dias && r.dias + (r.dias === '1' ? ' día' : ' días'); if (j.length > 1) return j.length + ' días'; return j[0][2] <= 4.8 ? 'Medio día' : j[0][2] <= 7.6 ? '1 día' : '1 día largo o 2' };
const dias = r => r.dura;
function fila(r) {
  const [n, rec] = partir(r.nombre);
  const b = nodo('button', { className: 'ruta', onclick: () => elegir(actual === r.id ? null : r.id) },
    nodo('span', {}, nodo('strong', { textContent: n }), rec && nodo('span', { className: 'rec', textContent: rec }),
      nodo('span', { className: 'meta' }, nodo('span', { className: 'tipo ' + r.tipo, textContent: r.tipo }), nodo('span', { textContent: km(r) }), dias(r) && nodo('span', { textContent: dias(r) }),
        r.dif && nodo('span', { textContent: 'Dificultad ' + r.dif }), r.alerta.startsWith('⚠️') && nodo('span', { className: 'con' }, icono('alerta'), 'Alerta'),
        r.estado !== 'no' && nodo('span', { className: r.estado, textContent: r.estado === 'si' ? 'Ya hecha' : 'Hecha en parte' }))),
    icono('abre'));
  b.setAttribute('aria-expanded', 'false');
  const li = nodo('li', {}, b); li.dataset.id = r.id;
  return li;
}
function listar(mover) {
  [...$('#filtros').children].forEach((b, i) => b.setAttribute('aria-pressed', activos.has(i))); $('#quitar').hidden = !activos.size;
  const q = plano($('#buscar').value.trim());
  vistas = rutas.filter(r => plano(r.nombre).includes(q) && [...activos].every(i => FILTROS[i][2](r)));
  $('#cuenta').textContent = vistas.length === 1 ? '1 ruta' : vistas.length ? vistas.length + ' rutas' : 'Ninguna ruta cumple con la búsqueda y los filtros.';
  $('#rutas').replaceChildren(...vistas.map(fila));
  if (!vistas.length) $('#rutas').append(nodo('li', {}, nodo('button', { className: 'boton vacio', textContent: 'Ver todas las rutas', onclick: limpiar })));
  if (actual && !vistas.includes(porId[actual])) return elegir(null);
  dibujarTodas(); if (actual) desplegar(false);
  else if (mover) { $('#lista').scrollTop = 0; if (vistas.length && vistas.length <= 12) encuadrar(L.latLngBounds(vistas.flatMap(r => lineas[r.id].flat()))); }
}
$('#buscar').oninput = () => listar(true);
$('#buscar').onkeydown = e => { if (e.key === 'Enter') e.target.blur() };

// ---- mapa ----
const capas = { Mapa: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© colaboradores de OpenStreetMap' }),
  Relieve: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© OpenStreetMap, SRTM · © OpenTopoMap (CC-BY-SA)' }),
  Satélite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18, attribution: '© Esri, Maxar, Earthstar Geographics' }) };
const mapa = L.map('mapa', { layers: [capas.Mapa], zoomControl: false, attributionControl: false }).fitBounds([[5.55, -76.2], [6.95, -74.7]]);
L.control.attribution({ prefix: '<a href="https://leafletjs.com">Leaflet</a>' }).addTo(mapa);
L.control.layers(capas).addTo(mapa);
if (matchMedia('(hover:hover)').matches) L.control.zoom({ position: 'topright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(mapa);
const lienzo = L.canvas({ padding: .3 }), todas = L.layerGroup().addTo(mapa), capa = L.layerGroup().addTo(mapa);
let punto, limites, pedido = 0;
function margen() {
  const g = document.body.classList.contains('grande');
  return { paddingTopLeft: [28, innerWidth < 900 ? 78 : 34], paddingBottomRight: [innerWidth < 900 ? 66 : 80, g ? 130 : 34], maxZoom: 13, animate: !quieto, duration: .4 };
}
function encuadrar(b) { limites = b; mapa.fitBounds(b, margen()) }
function dibujarTodas() {
  todas.clearLayers();
  for (const r of vistas) if (r.id !== actual) L.polyline(lineas[r.id], { renderer: lienzo, interactive: false, color: '#343a40', weight: actual ? 2 : 3, opacity: actual ? .28 : .5 }).addTo(todas);
}
function trazo(g) {
  L.polyline([...g.p, ...g.d], { color: '#fff', weight: 9, opacity: .9, interactive: false }).addTo(capa);
  for (const t in g) if (g[t].length) L.polyline(g[t], { color: COLOR[t], weight: 5, dashArray: t === 'x' ? '4 10' : null, interactive: false }).addTo(capa);
}
// Un toque busca las rutas que pasan cerca; si son varias, deja escoger.
mapa.on('click', e => {
  const p = mapa.latLngToLayerPoint(e.latlng), cerca = [];
  for (const r of vistas) {
    let m = 1e9;
    for (const s of lineas[r.id]) for (let i = 1, a = mapa.latLngToLayerPoint(s[0]); i < s.length; i++) { const b = mapa.latLngToLayerPoint(s[i]); m = Math.min(m, L.LineUtil.pointToSegmentDistance(p, a, b)); a = b }
    if (m < 16) cerca.push([m, r]);
  }
  if (!cerca.length) return;
  if (cerca.length === 1) return elegir(cerca[0][1].id);
  const l = cerca.sort((a, b) => a[0] - b[0]).slice(0, 25).map(([, r]) => nodo('button', { textContent: partir(r.nombre)[0], onclick() { mapa.closePopup(); elegir(r.id) } }));
  L.popup({ maxHeight: Math.min(260, mapa.getSize().y - 130), minWidth: 210, autoPanPaddingTopLeft: [10, 72] }).setLatLng(e.latlng).setContent(nodo('div', { className: 'elegir' }, nodo('b', { textContent: cerca.length + ' rutas pasan por aquí' }), ...l)).openOn(mapa);
});
mapa.on('locationfound', e => { punto?.remove(); punto = L.circleMarker(e.latlng, { radius: 8, color: '#fff', weight: 3, fillColor: '#1c7ed6', fillOpacity: 1 }).addTo(mapa) });
mapa.on('locationerror', () => L.popup().setLatLng(mapa.getCenter()).setContent('No se pudo obtener tu ubicación. Revisa el permiso del navegador.').openOn(mapa));
$('#yo').onclick = () => mapa.locate({ setView: true, maxZoom: 13 });
new ResizeObserver(() => { mapa.invalidateSize({ pan: false }); if (limites && actual) mapa.fitBounds(limites, { ...margen(), animate: false }) }).observe($('#mapa'));

// ---- ruta elegida: se ve en el mapa y se abre en la misma lista ----
const repartir = (l, n) => l.length <= n ? l : Array.from({ length: n }, (_, i) => l[Math.round(i * (l.length - 1) / (n - 1))]);   // Google Maps acepta 9 paradas
function gmaps(p) {
  const c = p.map(x => x[1] + ',' + x[2]), u = new URL('https://www.google.com/maps/dir/?api=1&travelmode=driving');
  u.searchParams.set('origin', c[0]); u.searchParams.set('destination', c.at(-1));
  if (c.length > 2) u.searchParams.set('waypoints', repartir(c.slice(1, -1), 9).join('|'));
  return u.href;
}
async function compartir(r, b) {
  const url = location.origin + location.pathname + enlace(r.id);
  try { if (navigator.share) return await navigator.share({ title: r.nombre, text: r.nombre, url }); await navigator.clipboard.writeText(url); b.lastChild.textContent = 'Enlace copiado' }
  catch (e) { if (e.name !== 'AbortError') b.lastChild.textContent = 'No se pudo copiar' }
}
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fecha = f => f.includes('-') ? MES[+f.slice(5) - 1] + ' ' + f.slice(0, 4) : f;
const grupo = (titulo, l) => l.length ? nodo('details', {}, nodo('summary', {}, `${titulo} (${l.length})`, icono('abre')),
  nodo('ul', { className: 'fuentes' }, ...l.map(f => nodo('li', {}, nodo('a', { ...ext, href: f.url }, f.titulo, nodo('small', { textContent: [f.autor, fecha(f.fecha)].filter(Boolean).join(' · ') })))))) : null;
function cuerpo(r) {
  const F = fuentes[r.id] || [], de = t => F.filter(f => f.tipo === t);
  const cifra = (t, v) => v ? nodo('div', {}, nodo('dt', { textContent: t }), nodo('dd', { textContent: v })) : null;
  const aviso = (...h) => nodo('p', { className: 'aviso' }, icono('alerta'), nodo('span', {}, ...h)), al = r.alerta.replace(/^⚠️\s*/, '');
  return nodo('div', { className: 'cuerpo' },
    nodo('dl', { className: 'cifras' }, cifra('Destapado', r.off && r.off + (/\d$/.test(r.off) ? ' km' : '')), cifra('En el trazado', r.km === String(r.trazoKm) ? '' : `${r.trazoKm} km, ${r.trazoOff} destapados`),
      r.jornadas?.length === 1 && r.jornadas[0][2] <= 7.6 ? cifra('Saliendo a las 7', 'regreso hacia las ' + hora(llegada(r.jornadas[0][2]))) : null),
    r.jornadas?.length > 1 && nodo('ol', { className: 'jornadas' }, ...r.jornadas.map(([k, o, h], i) => nodo('li', {}, nodo('b', { textContent: `Día ${i + 1}` }), ` ${k} km, ${o} destapados, unas ${Math.max(1, Math.round(h))} h en moto`, r.noches[i] && nodo('small', { textContent: 'Dormir en ' + r.noches[i] })))),
    conAlerta(r) ? aviso(r.alertaUrl ? nodo('a', { ...ext, href: r.alertaUrl, textContent: al }) : al) : null,
    r.notas && nodo('p', { textContent: r.notas }),
    nodo('div', { className: 'botones' }, nodo('button', { className: 'boton', onclick() { compartir(r, this) } }, icono('compartir'), 'Compartir'),
      nodo('a', { className: 'boton', href: `gpx/${r.id}.gpx`, download: r.id + '.gpx' }, icono('bajar'), 'Bajar GPX'),
      nodo('a', { ...ext, className: 'boton maps', href: gmaps(r.puntos) }, icono('ir'), 'Google Maps')),
    grupo('Videos de esta ruta', de('video')), grupo('Tracks de otros moteros', de('track')), grupo('Relatos y guías', de('relato')),
    nodo('details', {}, nodo('summary', {}, 'Sobre este trazado', icono('abre')),
      nodo('p', { className: 'nota', textContent: (r.aviso ? r.aviso.replace(/\.?$/, '. ') : '') + 'Es aproximado, sobre OpenStreetMap, sin probar en moto. Algunos videos cubren solo una parte. Google Maps puede cambiar el destapado por pavimento: para seguir la ruta, usa el GPX.' })));
}
function desplegar(subir) {
  document.querySelectorAll('.abierta').forEach(li => { li.classList.remove('abierta'); li.firstChild.setAttribute('aria-expanded', 'false'); li.lastChild.remove() });
  const li = actual && $(`#rutas>[data-id="${actual}"]`);
  if (!li) return;
  li.classList.add('abierta'); li.firstChild.setAttribute('aria-expanded', 'true'); li.append(cuerpo(porId[actual]));
  if (subir) $('#lista').scrollTop += li.getBoundingClientRect().top - $('#filtros').getBoundingClientRect().bottom;
}
async function pintar() {
  const id = actual, yo = ++pedido;
  capa.clearLayers(); mapa.closePopup(); dibujarTodas(); $('#ley').hidden = true;
  const r = porId[id], [n] = r ? partir(r.nombre) : [];
  document.title = r ? r.nombre + ' · Rutas 2027' : 'Rutas 2027';
  $('#actual').replaceChildren(...r ? [nodo('b', { textContent: n }), nodo('small', { textContent: [km(r), dias(r), r.dif && 'dificultad ' + r.dif].filter(Boolean).join(' · ') })] : [nodo('span', { textContent: 'Toca una línea o usa las flechas' })]);
  if (!r) { limites = null; return }
  const previo = L.polyline(lineas[id], { color: '#495057', weight: 5, interactive: false }).addTo(capa);
  encuadrar(previo.getBounds());
  try {
    const d = await json(`datos/${id}.json`); if (yo !== pedido) return;
    const g = { p: [], d: [], x: [] };
    for (const [t, s] of d.tramos) g[t].push(s);
    previo.remove(); trazo(g);
    const circular = d.puntos[0][0] === d.puntos.at(-1)[0];
    d.puntos.forEach(([n, a, o], i) => { if (circular && i === d.puntos.length - 1) return; L.circleMarker([a, o], { radius: 6, color: '#1c1f23', weight: 2, fillColor: i ? '#fff' : '#51cf66', fillOpacity: 1, bubblingMouseEvents: true }).bindTooltip(nodo('span', { textContent: n }), { permanent: d.puntos.length < 6, direction: 'top', offset: [0, -5] }).addTo(capa) });
    $('#ley').replaceChildren(...[['p', 'Pavimento'], ['d', 'Destapado'], ['x', 'Sin vía en el mapa']].filter(([t]) => g[t].length).map(([t, n]) => nodo('span', {}, nodo('i', { style: `border-color:${COLOR[t]};border-top-style:${t === 'x' ? 'dotted' : 'solid'}` }), n)));
    $('#ley').hidden = false;
  } catch { if (yo === pedido) { $('#ley').textContent = 'Trazado simplificado: revisa la conexión.'; $('#ley').hidden = false } }
}

// ---- historial: "atrás" reduce el mapa o cierra la ruta; pasar de una ruta a otra no acumula pasos ----
const grande = () => document.body.classList.contains('grande');
function ponerGrande(si) {
  document.body.classList.toggle('grande', si);
  const b = $('#agrandar'), t = si ? 'Reducir el mapa' : 'Agrandar el mapa';
  b.setAttribute('aria-label', t); b.title = t; b.replaceChildren(icono(si ? 'chico' : 'grande'));
}
function elegir(id, subir = true) {
  if (id === actual) return;
  if (!id && history.state?.ruta && !grande()) return history.back();
  const nueva = !actual && id && !grande();
  actual = id;
  history[nueva ? 'pushState' : 'replaceState']({ ...history.state, ruta: nueva || history.state?.ruta }, '', id ? enlace(id) : './');
  desplegar(subir); pintar();
}
const paso = d => { if (!vistas.length) return; const i = vistas.findIndex(r => r.id === actual); elegir(vistas[i < 0 ? (d > 0 ? 0 : vistas.length - 1) : (i + d + vistas.length) % vistas.length].id) };
$('#previa').onclick = () => paso(-1);
$('#siguiente').onclick = () => paso(1);
$('#actual').onclick = () => actual && $('#agrandar').click();
$('#agrandar').onclick = () => { if (grande()) return history.back(); history.pushState({ ...history.state, grande: true }, '', location.search || './'); ponerGrande(true) };
onpopstate = e => {
  if (grande() && !e.state?.grande) { ponerGrande(false); history.replaceState({ ...e.state }, '', actual ? enlace(actual) : './'); return desplegar(true) }
  if (e.state?.grande && !grande()) ponerGrande(true);
  const id = new URLSearchParams(location.search).get('r');
  actual = porId[id] ? id : null; desplegar(!!actual); pintar();
};
addEventListener('keydown', e => { if (e.key === 'Escape' && (grande() || actual)) grande() ? history.back() : elegir(null) });

(async () => {
  try {
    const [h, i, f, l] = await Promise.all([json('hoja.json'), json('datos/indice.json'), json('fuentes.json'), json('datos/todas.json')]);
    const t = Object.fromEntries(i.map(x => [x.id, x])); fuentes = f; lineas = l;
    rutas = h.rutas.filter(r => t[r.id] && l[r.id]).map(r => ({ ...r, nombre: r.nombre || t[r.id].nombre, tipo: r.tipo || t[r.id].tipo, trazoKm: t[r.id].km, trazoOff: t[r.id].off, aviso: t[r.id].aviso, puntos: t[r.id].puntos, noches: t[r.id].noches || [], jornadas: t[r.id].jornadas })); rutas.forEach(r => r.dura = duracion(r));
    porId = Object.fromEntries(rutas.map(r => [r.id, r]));
    const [a, m, d] = h.fecha.split('-'); $('#pie').textContent = `Datos del ${+d} ${MES[m - 1]} ${a}. Confirma el estado de la vía y el orden público antes de salir.`;
    const id = new URLSearchParams(location.search).get('r');
    if (porId[id]) { activos.clear(); actual = id }
    history.replaceState(null, '', actual ? enlace(id) : './');
    listar(); desplegar(true); pintar();
    if (id && !actual) $('#cuenta').textContent = 'No se encontró esa ruta. Elige otra de la lista.';
  } catch (e) { console.error(e); $('#cuenta').textContent = 'No se pudieron cargar las rutas. Revisa la conexión y vuelve a abrir la página.' }
  navigator.serviceWorker?.register('sw.js');
})();
