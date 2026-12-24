"""El mapa del inicio de la VPN (src/renderer/tor-mapa.js): el mundo en una malla de medio grado.

    python build/mapa-vpn.py ne_50m_admin_0_countries.geojson

El archivo de entrada es Natural Earth 1:50m (naturalearthdata.com), de dominio público.
Hace falta shapely y numpy. No forma parte de la compilación: se corrió una vez.
"""
import json, os, sys
import numpy as np, shapely
from shapely.geometry import shape

ANCHO, ALTO, NORTE, PASO = 720, 280, 84, .5
B36 = '0123456789abcdefghijklmnopqrstuvwxyz'
def b36(n):
    s = ''
    while True:
        n, r = divmod(n, 36); s = B36[r] + s
        if not n: return s

paises = {}
for f in json.load(open(sys.argv[1], encoding='utf-8'))['features']:
    p = f['properties']; c = (p.get('ISO_A2_EH') or p.get('ISO_A2') or '').lower()
    if p.get('ADMIN') == 'Antarctica': continue
    c = c if len(c) == 2 and c.isalpha() else '_'
    paises.setdefault(c, []).append(shape(f['geometry']).buffer(0))
paises = {c: shapely.union_all(l) for c, l in paises.items()}

x, y = np.meshgrid(-180 + PASO * (np.arange(ANCHO) + .5), NORTE - PASO * (np.arange(ALTO) + .5)); x, y = x.ravel(), y.ravel()
de = np.full(x.shape, '', dtype=object)
for c, s in sorted(paises.items(), key=lambda q: -q[1].area):
    x0, y0, x1, y1 = s.bounds; k = np.where((x >= x0) & (x <= x1) & (y >= y0) & (y <= y1) & (de == ''))[0]
    if len(k): de[k[shapely.contains_xy(s, x[k], y[k])]] = c
centro = {}
for c, s in paises.items():
    if c == '_': continue
    g = max(s.geoms, key=lambda q: q.area) if s.geom_type == 'MultiPolygon' else s   # el trozo principal: Francia sin la Guayana
    p = g.centroid if g.contains(g.centroid) else g.representative_point()
    centro[c] = [round(p.x, 1), round(p.y, 1)]
    if not (de == c).any():   # los que no llegan a ocupar un punto (Mónaco, Singapur…): el más cercano
        if -56 < p.y < 84: de[int((NORTE - p.y) / PASO) * ANCHO + int((p.x + 180) / PASO) % ANCHO] = c

tramos = {}
i = 0
while i < len(de):
    c = de[i]; n = 1
    while (i + n) % ANCHO and de[i + n] == c: n += 1
    if c: tramos.setdefault(c, []).append(b36(i) + ('-' + b36(n) if n > 1 else ''))
    i += n
fuera = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'renderer', 'tor-mapa.js')
with open(fuera, 'w', encoding='utf-8', newline='\n') as f:
    f.write("""/* El mapa del inicio de la VPN (renderer/tor.js): el mundo en una malla de medio grado, sin la
   Antártida. Cada país (código de dos letras) lleva sus tramos: posición y largo en base 36; '_'
   es tierra que no es de ninguno. `centro`: longitud y latitud del centro de su trozo principal.
   Lo hace build/mapa-vpn.py con Natural Earth 1:50m, que es de dominio público. */
""")
    f.write('const TOR_MAPA = { ancho: %d, alto: %d, norte: %d, paso: %s, paises: {\n' % (ANCHO, ALTO, NORTE, PASO))
    f.write(',\n'.join("  %s: '%s'" % (c, ' '.join(t)) for c, t in sorted(tramos.items())))
    f.write('\n}, centro: ' + json.dumps(dict(sorted(centro.items())), separators=(',', ':')).replace('"', '') + ' };\n')
print(len(tramos), 'países,', (de != '').sum(), 'puntos,', os.path.getsize(fuera) // 1024, 'KB')
