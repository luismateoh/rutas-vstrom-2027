# Rutas 2027

App para el celular con las rutas en moto (se puede instalar y abre sin señal): <https://luismateoh.github.io/rutas-vstrom-2027/>. Cada ruta abre directo con `?r=<id>`.

Los trazados son aproximados: se calcularon sobre OpenStreetMap con Valhalla y BRouter y no se han probado en moto. Los kilómetros destapados salen de lo que diga el mapa.

- `rutas.json`: lugares, puntos de paso, referencia y aviso de cada ruta. Un punto con `~` se une en línea recta porque la vía no está en el mapa. Con `>` se llega por carretera. Cada ruta empieza y termina en Medellín, en la bomba más cercana a la salida. `noches` separa las jornadas y `horas` fija una duración conocida.
- Un punto con `>` se alcanza por carretera, sin buscar destapado (la llegada y el regreso).
- `"destapado": true` en una ruta prefiere vías sin pavimentar (BRouter con `destapado.brf`).
- `python3 trazar.py [id ...]`: vuelve a trazar y escribe `datos/` y `gpx/`. Después, `python3 trazar.py --indice`.
- `--indice` también escribe `datos/todas.json`: las líneas simplificadas que la app dibuja todas a la vez.
- Prueba local: `python3 -m http.server` y abrir `index.html`.

Datos de vías © colaboradores de OpenStreetMap (ODbL). Mapa con [Leaflet](https://leafletjs.com) (BSD-2). Los enlaces a Wikiloc y YouTube son solo referencias; aquí no se copian sus tracks.

Archivos de la app: `index.html`, `app.css`, `app.js`, `sw.js` (copia sin señal). `hoja.json` se genera desde la hoja del club con un publicador que vive en otro repositorio y deja por fuera los nombres; no se edita a mano. `fuentes.json` agrupa videos, tracks y relatos por ruta: si varias personas subieron la misma, va una sola ruta con todas sus fuentes.
