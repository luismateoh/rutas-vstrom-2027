#!/usr/bin/env python3
"""Traza las rutas de rutas.json con Valhalla/OpenStreetMap.

    python3 trazar.py [ruta ...]     escribe datos/<ruta>.json y gpx/<ruta>.gpx
    python3 trazar.py --indice       junta los resúmenes en datos/indice.json
"""
import functools, hashlib, json, math, pathlib, sys, time, urllib.parse, urllib.request
from xml.sax.saxutils import escape

AQUI = pathlib.Path(__file__).parent
CFG = json.loads((AQUI / "rutas.json").read_text())
CACHE = pathlib.Path.home() / ".cache/rutas-vstrom"; CACHE.mkdir(parents=True, exist_ok=True)
API = "https://valhalla1.openstreetmap.de/"


def post(ruta, cuerpo):
    for intento in (1, 2, 3):
        try:
            r = urllib.request.Request(API + ruta, json.dumps(cuerpo).encode(),
                                       {"Content-Type": "application/json", "User-Agent": "route-research-client"})
            return json.load(urllib.request.urlopen(r, timeout=40))
        except urllib.error.HTTPError as e:
            if e.code not in (429, 502, 503, 504) or intento == 3: raise
            time.sleep(4 * intento)


def decode(s):
    out, i, v = [], 0, [0, 0]
    while i < len(s):
        for k in (0, 1):
            n = sh = 0
            while True:
                b = ord(s[i]) - 63; i += 1
                n |= (b & 31) << sh; sh += 5
                if b < 32: break
            v[k] += ~(n >> 1) if n & 1 else n >> 1
        out.append([round(v[0] / 1e6, 5), round(v[1] / 1e6, 5)])
    return out


def recta(a, b):
    p = math.pi / 180
    h = math.sin((b[0]-a[0])*p/2)**2 + math.cos(a[0]*p)*math.cos(b[0]*p)*math.sin((b[1]-a[1])*p/2)**2
    return 12742 * math.asin(math.sqrt(h))


@functools.cache
def perfil():
    r = urllib.request.Request("https://brouter.de/brouter/profile", (AQUI / "destapado.brf").read_bytes(), {"User-Agent": "route-research-client"})
    j = json.load(urllib.request.urlopen(r, timeout=40))
    if "error" in j: raise ValueError(j["error"])
    return j["profileid"]


def por_destapado(a, b):
    """BRouter con destapado.brf: prefiere las vías sin pavimentar. Devuelve [(destapado, km, puntos)]."""
    q = urllib.parse.urlencode({"lonlats": f"{a[1]},{a[0]}|{b[1]},{b[0]}", "profile": perfil(), "alternativeidx": 0, "format": "geojson"})
    r = urllib.request.Request("https://brouter.de/brouter?" + q, headers={"User-Agent": "route-research-client"})
    f = json.load(urllib.request.urlopen(r, timeout=60))["features"][0]
    cab, *filas = f["properties"]["messages"]
    c = [[round(y, 5), round(x, 5)] for x, y, *_ in f["geometry"]["coordinates"]]
    out, i = [], 0
    for fila in filas:
        m = dict(zip(cab, fila)); tags = dict(t.split("=", 1) for t in m["WayTags"].split() if "=" in t)
        fin = [int(m["Latitude"]) / 1e6, int(m["Longitude"]) / 1e6]
        j = next((k for k in range(i + 1, len(c)) if abs(c[k][0] - fin[0]) < 2e-5 and abs(c[k][1] - fin[1]) < 2e-5), len(c) - 1)
        sup = tags.get("surface", "")
        off = sup not in ("paved", "asphalt", "concrete", "paving_stones", "sett") if sup else tags.get("highway") == "track"
        out.append((off, int(m["Distance"]) / 1000, c[i:j + 1])); i = j
    return out


def tramo(a, b, na, nb, pavimento, destapado):
    """[(tipo, km, puntos)] entre dos lugares; queda en caché para no repetir consultas."""
    f = CACHE / (hashlib.sha1(json.dumps([a, b, pavimento, destapado]).encode()).hexdigest() + ".json")
    if f.exists(): return json.loads(f.read_text())
    leg = post("route", {"locations": [{"lat": x, "lon": y} for x, y in (a, b)], "costing": "motorcycle", "costing_options": {"motorcycle":
               {"use_trails": 0, "use_highways": 1} if pavimento else {"use_trails": .6, "use_highways": .1}}})["trip"]["legs"][0]
    km, out, seguro = leg["summary"]["length"], [], True
    if destapado and not pavimento:
        try: out = [("d" if d else "p", k, s) for d, k, s in por_destapado(a, b)]
        except OSError as e: print(f"  {na}–{nb}: sin BRouter ({e})", flush=True); seguro = getattr(e, "code", 0) == 400   # 400: ese punto no tiene vía destapada, no cambia al repetir
        time.sleep(4)
        if sum(p[1] for p in out) > 2 * max(km, 3): out = []   # si el destapado da un rodeo, queda el tramo normal
    if not out and km > 190: out = [("p", km, decode(leg["shape"]))]
    if not out:
        time.sleep(.6)
        m = post("trace_attributes", {"encoded_polyline": leg["shape"], "costing": "motorcycle", "shape_match": "map_snap",
                 "filters": {"attributes": ["edge.length", "edge.unpaved", "edge.begin_shape_index", "edge.end_shape_index", "shape"], "action": "include"}})
        s = decode(m["shape"])
        out = [("d" if e.get("unpaved") else "p", e["length"], s[e["begin_shape_index"]:e["end_shape_index"] + 1]) for e in m["edges"]]
    time.sleep(.6)
    if seguro: f.write_text(json.dumps(out))
    return out


def trazar(slug):
    r = CFG["rutas"][slug]
    nombres = [p.lstrip("~>") for p in r["puntos"]]
    pts = [CFG["lugares"][n] for n in nombres]
    tramos, largos, noches = [], [], list(r.get("noches", []))   # tramo: [tipo, [[lat, lon], ...]]; tipo p=pavimento d=destapado x=sin vía en el mapa
    jornadas = [[0, 0, 0]]   # km, km destapados, horas rodando a 45 km/h por pavimento y 20 por destapado
    for a, b, na, nb, crudo in zip(pts, pts[1:], nombres, nombres[1:], r["puntos"][1:]):
        j = jornadas[-1]
        if crudo.startswith("~"):
            tramos.append(["x", [a, b]]); j[2] += recta(a, b) * 1.6 / 20
        else:
            partes = tramo(a, b, na, nb, crudo.startswith(">") or r["tipo"] == "ON", bool(r.get("destapado")))
            km = sum(p[1] for p in partes)
            if km > 4 * max(recta(a, b), 3): largos.append(f"{na}–{nb} {km:.0f} km")
            for t, k, seg in partes:
                j[0] += k; j[1] += k if t == "d" else 0; j[2] += k / (20 if t == "d" else 45)
                if tramos and tramos[-1][0] == t and tramos[-1][1][-1] == seg[0]: tramos[-1][1] += seg[1:]
                else: tramos.append([t, list(seg)])
        if noches and nb == noches[0]: noches.pop(0); jornadas.append([0, 0, 0])
    if "horas" in r: jornadas[0][2] = r["horas"]   # duración conocida: al mapa le falta destapado
    total, off = sum(j[0] for j in jornadas), sum(j[1] for j in jornadas)
    d = {"id": slug, "tipo": r["tipo"], "nombre": r["nombre"], "km": round(total), "off": round(off), "ref": r["ref"], "aviso": r["aviso"],
         "noches": r.get("noches", []), "jornadas": [[round(k), round(o), round(h, 1)] for k, o, h in jornadas], "puntos": [[n, *p] for n, p in zip(nombres, pts)]}
    (AQUI / "datos" / f"{slug}.json").write_text(json.dumps({**d, "tramos": tramos}, ensure_ascii=False, separators=(",", ":")))
    x = ['<?xml version="1.0" encoding="UTF-8"?>', '<gpx version="1.1" creator="rutas-vstrom-2027" xmlns="http://www.topografix.com/GPX/1/1">',
         f"<metadata><name>{escape(r['nombre'])} (aproximada)</name><desc>{escape('Trazado aproximado sobre OpenStreetMap, sin probar en moto. ' + r['aviso'])}</desc></metadata>"]
    x += [f'<wpt lat="{a}" lon="{o}"><name>{escape(n)}</name></wpt>' for n, a, o in d["puntos"]]
    x += [f"<trk><name>{escape(r['nombre'])} (aproximada)</name><trkseg>"]
    for t, seg in tramos:
        x += ["</trkseg><trkseg>"] if t == "x" else [f'<trkpt lat="{a}" lon="{o}"/>' for a, o in seg]
    (AQUI / "gpx" / f"{slug}.gpx").write_text("\n".join(x + ["</trkseg></trk></gpx>"]) + "\n")
    print(f"{slug}: {total:.0f} km, {off:.0f} destapados,", " + ".join(f"{j[2]:.1f} h" for j in jornadas), "REVISAR " + ", ".join(largos) if largos else "", flush=True)


if sys.argv[1:] == ["--indice"]:
    lista, todas = [], {}
    def unir(tramos):   # junta tramos seguidos: en la vista general no importa el tipo de vía
        out = []
        for _, s in tramos:
            if out and out[-1][1][-1] == s[0]: out[-1][1] += s[1:]
            else: out.append([0, list(s)])
        return out
    def simplificar(p, tol=.0012):   # Douglas-Peucker, unos 130 m
        deja, pila = {0, len(p) - 1}, [(0, len(p) - 1)]
        while pila:
            i, j = pila.pop(); (ax, ay), (bx, by) = p[i], p[j]; dx, dy = bx - ax, by - ay; n = dx * dx + dy * dy
            mejor, k = tol, None
            for q in range(i + 1, j):
                x, y = p[q]; u = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / n)) if n else 0
                r = math.hypot(x - ax - u * dx, y - ay - u * dy)
                if r > mejor: mejor, k = r, q
            if k: deja.add(k); pila += [(i, k), (k, j)]
        return [[round(p[i][0], 4), round(p[i][1], 4)] for i in sorted(deja)]
    for s in CFG["rutas"]:
        d = json.loads((AQUI / "datos" / f"{s}.json").read_text()); todas[s] = [simplificar(t) for _, t in unir(d.pop("tramos"))]; lista.append(d)
    (AQUI / "datos" / "indice.json").write_text(json.dumps(lista, ensure_ascii=False, indent=0))
    (AQUI / "datos" / "todas.json").write_text(json.dumps(todas, separators=(",", ":")))
    print(len(lista), "rutas")
else:
    for s in sys.argv[1:] or CFG["rutas"]:
        try: trazar(s)
        except Exception as e: print(s, "ERROR", e, getattr(e, "read", lambda: b"")()[:150], flush=True)
