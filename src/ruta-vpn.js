/* ===== Dónde va cada cosa en la ruta de la VPN (2026-12-24) =====
   El inicio de la VPN enseña los tres saltos de verdad sobre el mapa (renderer/tor-ruta.js).
   Los países salen los que salen: puede tocar España, Suecia, Rumanía y Alemania, o Perú y tres
   veces Alemania. Aquí se decide hasta dónde se acerca el mapa y dónde va cada punto, cada línea
   y cada letrero para que nada se pise. Sin DOM: se prueba en test/ruta-vpn.test.js. */
(function (raiz) {
  const RAD = Math.PI / 180, entre = (v, a, b) => Math.max(a, Math.min(b, v));
  const dentro = (x, y, r, m = 0) => x > r.x - m && x < r.x + r.w + m && y > r.y - m && y < r.y + r.h + m;
  const pisa = (a, b, m = 0) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + m > 0 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + m > 0;

  // Las longitudes seguidas, cortando el mundo por donde no hay nadie: de Chile a Japón no se cruza Europa.
  function seguidas(lons) {
    const o = [...lons].sort((a, b) => a - b); let corte = o[0], hueco = o[0] + 360 - o[o.length - 1];
    for (let i = 1; i < o.length; i++) if (o[i] - o[i - 1] > hueco) { hueco = o[i] - o[i - 1]; corte = o[i]; }
    return lons.map((l) => (l < corte ? l + 360 : l));
  }

  /* La proyección de Miller, la de muchos atlas, igual que en naviris.site. Antes la longitud se encogía según
     la altura de la ruta, y en cuanto pasaba por el norte África y Sudamérica salían estrechas («mapa mundo
     deformado», Dosa, 2026-12-28). `alza`: a qué altura del mapa cae una latitud, en grados de longitud. */
  const alza = (lat) => Math.asinh(Math.tan(lat * .8 * RAD)) * 1.25 / RAD, baja = (alto) => Math.atan(Math.sinh(alto * RAD / 1.25)) / RAD / .8;

  // El mapa que enseña a todos: { lon, alto, x, y, esc }: qué punto del mundo cae en (x, y), y píxeles por grado de longitud.
  function camara(W, H, sitios, titulo = 150, otra = false) {
    const lons = seguidas(sitios.map((s) => s[0])), altos = sitios.map((s) => alza(s[1]));
    const lon = (Math.min(...lons) + Math.max(...lons)) / 2, alto = (Math.min(...altos) + Math.max(...altos)) / 2;
    const dlon = Math.max(...lons) - Math.min(...lons), dalto = Math.max(...altos) - Math.min(...altos);
    // A la derecha del título o, si no caben cerca, por debajo de él y a todo lo ancho.
    const zonas = [[.36, .17, .44, .54], [.14, Math.max(.27, (titulo + 46) / H), .7, 0]].map(([x, y, w, h]) => ({ x: x * W, y: y * H, w: w * W, h: (h || Math.max(.2, .71 - y)) * H }));
    const cabe = (z) => Math.min(14.5 * Math.max(.75, Math.min(1.35, W / 1216)), z.w / Math.max(.01, dlon), z.h / Math.max(.01, dalto));
    const z = (cabe(zonas[0]) >= cabe(zonas[1]) * .8) !== otra ? zonas[0] : zonas[1];
    return { lon, alto, x: z.x + z.w / 2, y: z.y + z.h / 2, esc: cabe(z), lons };
  }
  const punto = (c, lon, lat) => [c.x + (lon - c.lon) * c.esc, c.y - (alza(lat) - c.alto) * c.esc];

  // Una curva de a a b que se abre hacia un lado: su punto de control, y unos cuantos puntos por los que pasa.
  const control = ([a, b], [c, d], k) => [(a + c) / 2 + (d - b) * k, (b + d) / 2 - (c - a) * k];
  function pasa(p, q, k, n = 14) { const [mx, my] = control(p, q, k), r = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; r.push([u * u * p[0] + 2 * u * t * mx + t * t * q[0], u * u * p[1] + 2 * u * t * my + t * t * q[1]]); } return r; }

  /* `sitios`: [lon, lat] de cada punto, en orden. `letreros`: [ancho, alto] de cada uno.
     `vetos`: rectángulos que no se tapan (título, barra…). Devuelve { cam, nodos, curvas, letreros }. */
  function coloca(d) {
    // Si algo se pisa (`mal` de 100 o más), se prueba más suelto y con el otro encuadre, y se queda el mejor.
    let mejor = null;
    for (const [otra, aire] of [[false, 1], [false, 1.3], [true, 1], [true, 1.3], [false, .8]]) { const r = intenta(d, otra, aire); if (!mejor || r.mal < mejor.mal) mejor = r; if (mejor.mal < 100) break; }
    return mejor;
  }
  function intenta({ W, H, sitios, letreros, vetos = [], titulo }, otra, aire) {
    const cam = camara(W, H, sitios, titulo, otra), n = sitios.length, junto = entre(W / 11.5, 76, 118) * aire;
    const nodos = sitios.map((s, i) => punto(cam, cam.lons[i], s[1])), casa = nodos.map((p) => [...p]);
    // Los del mismo país (o de al lado) caerían uno encima de otro: se separan, y el último es el que menos se mueve.
    const pesa = (i) => (i === n - 1 ? .15 : 1), AB = [200, 285, 20, 100];
    for (let v = 0; v < 90; v++) {
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        let dx = nodos[j][0] - nodos[i][0], dy = nodos[j][1] - nodos[i][1], d = Math.hypot(dx, dy);
        if (d >= junto) continue;
        if (d < 6) { const a = AB[i % 4] * RAD; dx = -Math.cos(a); dy = -Math.sin(a); d = 1; }
        const f = (junto - Math.min(d, junto)) * .5 / d, pi = pesa(i) / (pesa(i) + pesa(j)), pj = 1 - pi;
        nodos[i][0] -= dx * f * pi; nodos[i][1] -= dy * f * pi; nodos[j][0] += dx * f * pj; nodos[j][1] += dy * f * pj;
      }
      for (let i = 0; i < n; i++) {
        const p = nodos[i];
        if (v < 60) for (const k of [0, 1]) p[k] += (casa[i][k] - p[k]) * .03;   // sin irse lejos de su país
        for (const r of vetos) if (dentro(p[0], p[1], r, 34)) { const sale = [[p[0] - (r.x - 34), -1, 0], [r.x + r.w + 34 - p[0], 1, 0], [p[1] - (r.y - 34), 0, -1], [r.y + r.h + 34 - p[1], 0, 1]].filter(([d, x, y]) => dentro(p[0] + x * d, p[1] + y * d, { x: 20, y: 20, w: W - 40, h: H - 40 })).sort((a, b) => a[0] - b[0])[0]; if (sale) { p[0] += sale[1] * sale[0]; p[1] += sale[2] * sale[0]; } }
        p[0] = entre(p[0], W * .06, W * .94); p[1] = entre(p[1], H * .09, H * .78);
      }
    }
    // Hacia dónde se abre cada línea: la combinación que menos pisa.
    const K = .25; let curvas = [], mejor = Infinity;
    for (let c = 0; c < 1 << (n - 1); c++) {
      const ks = Array.from({ length: n - 1 }, (_, i) => (c >> i & 1 ? -K : K)), l = ks.map((k, i) => pasa(nodos[i], nodos[i + 1], k)); let mal = 0;
      l.forEach((t, i) => {
        if (i && ks[i] !== ks[i - 1]) mal += 1;
        for (const [x, y] of t.slice(1, -1)) { if (x < 14 || y < 14 || x > W - 14 || y > H - 14) mal += 30; for (const r of vetos) if (dentro(x, y, r, 12)) mal += 12; nodos.forEach((p, j) => { if (j !== i && j !== i + 1 && Math.hypot(p[0] - x, p[1] - y) < 34) mal += 20; }); }
        for (let j = 0; j < i; j++) for (let a = 1; a < t.length - 1; a++) for (let b = 1; b < l[j].length - 1; b++) if (Math.hypot(t[a][0] - l[j][b][0], t[a][1] - l[j][b][1]) < 12) mal += 6;
      });
      if (mal < mejor) { mejor = mal; curvas = ks; }
    }
    // Los letreros: ocho sitios alrededor de cada punto.
    const trazos = curvas.flatMap((k, i) => pasa(nodos[i], nodos[i + 1], k, 40)), S = 24;
    const opciones = nodos.map(([x, y], i) => {
      const [w, h] = letreros[i], G = i === n - 1 ? S + 4 : S;
      return [[x + G, y - h / 2], [x - G - w, y - h / 2], [x + G - 4, y - h - 10], [x - G + 4 - w, y - h - 10], [x + G - 4, y + 10], [x - G + 4 - w, y + 10], [x - w / 2, y - h - G], [x - w / 2, y + G]].map(([a, b], s) => {
        const r = { x: a, y: b, w, h }; let mal = s * .4;
        if (a < 12 || b < 12 || a + w > W - 12 || b + h > H - 12) mal += 400;
        for (const v of vetos) if (pisa(r, v, 10)) mal += 200;
        nodos.forEach((p, j) => { if (j !== i && dentro(p[0], p[1], r, 14)) mal += 120; });
        for (const [px, py] of trazos) if (dentro(px, py, r, 5)) mal += 5;
        return { r, mal };
      });
    });
    let sitio = null, menos = Infinity;
    const prueba = (i, van, mal) => {
      if (mal >= menos) return;
      if (i === n) { menos = mal; sitio = van; return; }
      for (const o of opciones[i]) prueba(i + 1, [...van, o.r], mal + o.mal + van.reduce((s, r) => s + (pisa(r, o.r, 8) ? 150 : 0), 0));
    };
    prueba(0, [], 0);
    return { cam, nodos, curvas, letreros: sitio, mal: menos };
  }

  const api = { coloca, camara, alza, baja, punto, control, pasa, seguidas, pisa };
  if (typeof module === 'object' && module.exports) module.exports = api; else raiz.naviRuta = api;
})(typeof window !== 'undefined' ? window : globalThis);
