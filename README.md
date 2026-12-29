# Rutas 2027

Visor de rutas en moto: <https://luismateoh.github.io/rutas-vstrom-2027/>. Cada ruta abre directo con `?r=<id>`.

Los trazados son aproximados: se calcularon sobre OpenStreetMap con Valhalla y BRouter y no se han probado en moto. Los kilómetros destapados salen de lo que diga el mapa.

- `rutas.json`: lugares, puntos de paso, referencia y aviso de cada ruta. Un punto con `~` se une en línea recta porque la vía no está en el mapa.
- `"destapado": true` en una ruta prefiere vías sin pavimentar (BRouter con `destapado.brf`).
- `python3 trazar.py [id ...]`: vuelve a trazar y escribe `datos/` y `gpx/`. Después, `python3 trazar.py --indice`.
- Prueba local: `python3 -m http.server` y abrir `index.html`.

Datos de vías © colaboradores de OpenStreetMap (ODbL). Mapa con [Leaflet](https://leafletjs.com) (BSD-2). Los enlaces a Wikiloc y YouTube son solo referencias; aquí no se copian sus tracks.
