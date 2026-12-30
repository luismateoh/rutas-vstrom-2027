const $ = s => document.querySelector(s);
const nodo = (t, p = {}, ...h) => { const e = Object.assign(document.createElement(t), p); e.append(...h.filter(x => x != null && x !== '')); return e };
const plano = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const json = async u => { const r = await fetch(u); if (!r.ok) throw Error(u); return r.json() };
const COLOR = { p: '#1864ab', d: '#e8590c', x: '#c2255c' };
let rutas = [], porId = {}, fuentes = {}, scroll = 0, desdeLista = false;

// ---- lista ----
const maxDif = r => Math.max(0, ...(r.dif.match(/\d+/g) || []).map(Number));
const FILTROS = [
  ['OFF', 'tipo', r => r.tipo === 'OFF'], ['Mixta', 'tipo', r => r.tipo === 'MIXTA'], ['ON', 'tipo', r => r.tipo === 'ON'],
  ['1 día', 'dias', r => /^1/.test(r.dias)], ['2 días o más', 'dias', r => /[2-9]/.test(r.dias)],
  ['Dificultad hasta 3', 'dif', r => r.dif && maxDif(r) <= 3], ['Dificultad 4 o 5', 'dif', r => maxDif(r) >= 4],
  ['Sin hacer', 'hecha', r => r.estado !== 'si'], ['Sin alertas', 'alerta', r => !r.alerta || /^Sin noticias/.test(r.alerta)],
];
let activos = new Set(JSON.parse(sessionStorage.filtros || '[]'));
FILTROS.forEach(([n, g], i) => {
  const b = nodo('button', { textContent: n, onclick() {
    const estaba = activos.has(i);
    FILTROS.forEach((f, j) => f[1] === g && activos.delete(j));
    if (!estaba) activos.add(i);
    sessionStorage.filtros = JSON.stringify([...activos]); listar();
  } });
  $('#filtros').append(b);
});
function datos(r) {
  const d = nodo('div', { className: 'datos' });
  const dato = (n, v) => v && d.append(nodo('span', {}, n + ' ', nodo('b', { textContent: v })));
  dato('Km', r.km || (r.trazoKm + ' trazados')); dato('Destapado', r.off || (r.trazoOff ? r.trazoOff + ' en mapa' : '')); dato('Días', r.dias); dato('Dificultad', r.dif);
  return d;
}
const partir = n => { const i = n.indexOf(': '); return i < 0 ? [n, ''] : [n.slice(0, i), n.slice(i + 2)] };
const enlace = id => '?r=' + id;
function listar() {
  [...$('#filtros').children].forEach((b, i) => b.setAttribute('aria-pressed', activos.has(i)));
  const q = plano($('#buscar').value.trim());
  const v = rutas.filter(r => plano(r.nombre).includes(q) && [...activos].every(i => FILTROS[i][2](r)));
  $('#cuenta').textContent = v.length === 1 ? '1 ruta' : v.length + ' rutas';
  $('#rutas').replaceChildren(...v.map(r => {
    const [n, rec] = partir(r.nombre), f = (fuentes[r.id] || []).length;
    return nodo('a', { className: 'carta', href: enlace(r.id), onclick: e => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); ir(r.id) } },
      nodo('div', { className: 'fila' }, nodo('span', { className: 'tipo ' + r.tipo, textContent: r.tipo }),
        r.estado === 'si' ? nodo('span', { className: 'hecha', textContent: 'Ya hecha' }) : r.estado === 'parte' ? nodo('span', { className: 'parte', textContent: 'Hecha en parte' }) : null),
      nodo('h2', { textContent: n }), rec && nodo('p', { textContent: rec }), datos(r),
      r.alerta.startsWith('⚠️') || f ? nodo('p', { textContent: [r.alerta.startsWith('⚠️') && '⚠️ Con alerta', f && (f === 1 ? '1 fuente' : f + ' fuentes')].filter(Boolean).join(' · ') }) : null);
  }));
  if (!v.length) $('#rutas').append(nodo('button', { className: 'boton', textContent: 'Quitar filtros', onclick() { activos.clear(); sessionStorage.filtros = '[]'; $('#buscar').value = ''; listar() } }));
}
$('#buscar').oninput = listar;
function calendario(cal) {
  $('#cal').replaceChildren(...cal.map(c => {
    const r = c.destino && rutas.find(r => r.nombre === c.destino || partir(r.nombre)[0] === c.destino);
    return nodo(r ? 'a' : 'div', { className: 'carta cal' + (c.estado === 'Confirmada' ? ' conf' : ''), ...(r && { href: enlace(r.id) }) },
      nodo('div', { className: 'fila' }, nodo('b', { textContent: c.fecha }), nodo('span', { className: c.estado === 'Confirmada' ? 'hecha' : 'parte', textContent: c.estado })),
      nodo('h2', { textContent: c.destino || 'Sin destino todavía' }), nodo('p', { textContent: [c.puente, c.notas].filter(Boolean).join('. ') }));
  }));
}
function vista(v) {
  $('#v-rutas').hidden = v !== 'rutas'; $('#v-cal').hidden = v !== 'cal';
  document.querySelectorAll('#nav button').forEach(b => b.dataset.v === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
}
$('#nav').onclick = e => { const v = e.target.dataset.v; if (v) { vista(v); scrollTo(0, 0) } };

// ---- ficha ----
let mapa, capa, punto, limites;
function crearMapa() {
  const capas = { Mapa: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© colaboradores de OpenStreetMap' }),
    Relieve: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© OpenStreetMap, SRTM · © OpenTopoMap (CC-BY-SA)' }),
    Satélite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18, attribution: '© Esri, Maxar, Earthstar Geographics' }) };
  mapa = L.map('mapa', { layers: [capas.Mapa], zoomControl: false }).setView([6.3, -75.5], 8);
  L.control.layers(capas).addTo(mapa);
  capa = L.layerGroup().addTo(mapa);
  mapa.on('locationfound', e => { punto?.remove(); punto = L.circleMarker(e.latlng, { radius: 8, color: '#fff', weight: 3, fillColor: '#1c7ed6', fillOpacity: 1 }).addTo(mapa) });
  mapa.on('locationerror', () => L.popup().setLatLng(mapa.getCenter()).setContent('No se pudo obtener tu ubicación. Revisa el permiso del navegador.').openOn(mapa));
}
$('#yo').onclick = () => mapa.locate({ setView: true, maxZoom: 14 });
function agrandar(si) { document.body.classList.toggle('grande', si); $('#agrandar').textContent = si ? 'Reducir' : 'Agrandar'; if (mapa) { mapa.invalidateSize(); if (limites) mapa.fitBounds(limites, { padding: [35, 35] }) } }
$('#agrandar').onclick = () => agrandar(!document.body.classList.contains('grande'));
$('#volver').onclick = () => { if (document.body.classList.contains('grande') && innerWidth < 1000) agrandar(false); else if (desdeLista) history.back(); else { history.replaceState(null, '', './'); mostrar() } };

function gmaps(p) {
  const c = p.map(x => x[1] + ',' + x[2]), u = new URL('https://www.google.com/maps/dir/?api=1&travelmode=driving');
  u.searchParams.set('origin', c[0]); u.searchParams.set('destination', c.at(-1));
  if (c.length > 2) u.searchParams.set('waypoints', c.slice(1, -1).slice(0, 9).join('|'));
  return u.href;
}
async function compartir(r, b) {
  const url = location.origin + location.pathname + enlace(r.id);
  try { if (navigator.share) return await navigator.share({ title: r.nombre, text: r.nombre, url }); await navigator.clipboard.writeText(url); b.textContent = 'Enlace copiado' }
  catch (e) { if (e.name !== 'AbortError') prompt('Copia el enlace', url) }
}
const ext = { target: '_blank', rel: 'noopener' };
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fecha = f => f.includes('-') ? MES[+f.slice(5) - 1] + ' ' + f.slice(0, 4) : f;
function grupo(titulo, l) {
  if (!l.length) return [];
  const ul = nodo('ul', { className: 'fuentes' }, ...l.map((f, i) => nodo('li', { hidden: i >= 4 }, nodo('a', { ...ext, href: f.url }, f.titulo, nodo('small', { textContent: [f.autor, fecha(f.fecha)].filter(Boolean).join(' · ') })))));
  const mas = l.length > 4 && nodo('button', { className: 'boton mas', textContent: `Ver ${l.length - 4} más`, onclick() { [...ul.children].forEach(x => x.hidden = false); this.remove() } });
  return [nodo('h2', { textContent: titulo }), ul, mas || null];
}
async function abrir(id) {
  $('#listas').hidden = $('#nav').hidden = true; $('#detalle').hidden = false; scrollTo(0, 0);
  if (!mapa) crearMapa();
  capa.clearLayers(); limites = null; mapa.invalidateSize();
  const r = porId[id]; document.title = r.nombre + ' · Rutas 2027';
  const [n, rec] = partir(r.nombre), F = fuentes[id] || [], de = t => F.filter(f => f.tipo === t);
  const cifra = (t, v) => v ? nodo('div', {}, nodo('span', { textContent: t }), nodo('b', { textContent: v })) : null;
  const ley = nodo('div', { className: 'ley' }), maps = nodo('a', { ...ext, className: 'boton', textContent: 'Google Maps' });
  $('#cuerpo').replaceChildren(...[nodo('span', { className: 'tipo ' + r.tipo, textContent: r.tipo }), nodo('h1', { textContent: n }), rec && nodo('p', { textContent: rec }), ley,
    r.alerta && !/^Sin noticias/.test(r.alerta) ? nodo('p', { className: 'aviso' }, r.alertaUrl ? nodo('a', { ...ext, href: r.alertaUrl, textContent: r.alerta }) : r.alerta) : null,
    nodo('div', { className: 'cifras' }, cifra('Km totales', r.km), cifra('Destapado', r.off && r.off + (/\d$/.test(r.off) ? ' km' : '')), cifra('Días', r.dias), cifra('Dificultad', r.dif && r.dif + ' de 5'),
      cifra('Km del trazado', `${r.trazoKm}, ${r.trazoOff} destapados`), cifra('¿Ya se hizo?', r.hecho || 'No')),
    nodo('div', { className: 'botones' }, nodo('button', { className: 'boton uno', textContent: 'Compartir', onclick() { compartir(r, this) } }), nodo('a', { className: 'boton', href: `gpx/${id}.gpx`, download: id + '.gpx', textContent: 'Descargar GPX' }), maps),
    r.notas && nodo('h2', { textContent: 'Notas' }), r.notas && nodo('p', { textContent: r.notas }), r.aviso && nodo('p', { className: 'aviso', textContent: 'Trazado: ' + r.aviso }),
    ...grupo('Videos de esta ruta', de('video')), ...grupo('Tracks de otros moteros', de('track')), ...grupo('Relatos y guías', de('relato')),
    nodo('p', { className: 'nota', style: 'margin-top:20px', textContent: 'Trazado aproximado sobre OpenStreetMap, sin probar en moto. Algunos videos cubren solo una parte. Google Maps puede cambiar el destapado por pavimento: para seguir la ruta, usa el GPX.' })].filter(Boolean));
  try {
    const d = await json(`datos/${id}.json`); if (new URLSearchParams(location.search).get('r') !== id) return;
    const todo = [], g = { p: [], d: [], x: [] };
    for (const [t, s] of d.tramos) { g[t].push(s); todo.push(...s) }
    L.polyline([...g.p, ...g.d], { color: '#fff', weight: 9, opacity: .9 }).addTo(capa);
    for (const t in g) if (g[t].length) L.polyline(g[t], { color: COLOR[t], weight: 5, dashArray: t === 'x' ? '4 10' : null }).addTo(capa);
    const circular = d.puntos[0][0] === d.puntos.at(-1)[0];
    d.puntos.forEach(([n, a, o], i) => { if (circular && i === d.puntos.length - 1) return; L.circleMarker([a, o], { radius: 6, color: '#1c1f23', weight: 2, fillColor: i ? '#fff' : '#51cf66', fillOpacity: 1 }).bindTooltip(nodo('span', { textContent: n }), { permanent: d.puntos.length < 7, direction: 'top', offset: [0, -5] }).addTo(capa) });
    for (const [t, n] of [['p', 'Pavimento'], ['d', 'Destapado'], ['x', 'Sin vía en el mapa']]) if (g[t].length) ley.append(nodo('span', {}, nodo('i', { style: `border-color:${COLOR[t]};border-top-style:${t === 'x' ? 'dotted' : 'solid'}` }), n));
    maps.href = gmaps(d.puntos); limites = L.latLngBounds(todo); mapa.fitBounds(limites, { padding: [35, 35] });
  } catch { ley.textContent = 'No se pudo cargar el trazado. Revisa la conexión.' }
}
function ir(id) { scroll = scrollY; desdeLista = true; history.pushState({ lista: true }, '', enlace(id)); mostrar() }
function mostrar() {
  const id = new URLSearchParams(location.search).get('r');
  if (document.body.classList.contains('grande')) { document.body.classList.remove('grande'); $('#agrandar').textContent = 'Agrandar' }
  if (id && porId[id]) return abrir(id);
  $('#detalle').hidden = true; $('#listas').hidden = $('#nav').hidden = false; document.title = 'Rutas 2027';
  if (id) $('#cuenta').textContent = 'No se encontró esa ruta. Elige otra de la lista.';
  scrollTo(0, scroll);
}
onpopstate = mostrar;

(async () => {
  try {
    const [h, i, f] = await Promise.all([json('hoja.json'), json('datos/indice.json'), json('fuentes.json')]);
    const t = Object.fromEntries(i.map(x => [x.id, x])); fuentes = f;
    rutas = h.rutas.filter(r => t[r.id]).map(r => ({ ...r, nombre: r.nombre || t[r.id].nombre, tipo: r.tipo || t[r.id].tipo, trazoKm: t[r.id].km, trazoOff: t[r.id].off, aviso: t[r.id].aviso }));
    porId = Object.fromEntries(rutas.map(r => [r.id, r]));
    listar(); calendario(h.calendario);
    const [a, m, d] = h.fecha.split('-'); $('#pie').textContent = `Datos del ${+d} ${MES[m - 1]} ${a}. Confirma el estado de la vía y el orden público antes de salir.`;
    mostrar();
  } catch (e) { console.error(e); $('#cuenta').textContent = 'No se pudieron cargar las rutas. Revisa la conexión y vuelve a abrir la página.' }
  navigator.serviceWorker?.register('sw.js');
})();
