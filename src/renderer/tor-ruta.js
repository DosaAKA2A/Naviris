/* ===== El mapa del inicio de la VPN (Dosa eligió la G, «la ruta», 2026-12-24) =====
   Los tres saltos de verdad sobre un mapa de puntos. Los puntos están quietos en la pantalla,
   como un panel de luces, y es el mundo el que se mueve por debajo: así sale igual de limpio de
   cerca que de lejos, y solo se pintan los que se ven. Se anima al conectar y al cambiar de
   camino; el resto del tiempo no corre nada. Dónde va cada cosa: ruta-vpn.js. Solo se carga
   dentro de la VPN (renderer/tor.js).

   Va ligero (Dosa, 2026-12-24: «quizá vaya poco fluido»): el mapa es una imagen de un píxel por
   punto, unos 7.500 en total, que la tarjeta gráfica agranda, y los redondos los pone una
   máscara. Dibujar los círculos uno a uno bajaba de 180 a 115 cuadros por segundo. */
(() => {
  const M = TOR_MAPA, R = window.naviRuta, C = M.centro;
  // La malla: qué país hay en cada medio grado (0, mar).
  const malla = new Uint8Array(M.ancho * M.alto), num = {};
  Object.keys(M.paises).forEach((c, k) => { num[c] = k + 1; for (const t of M.paises[c].split(' ')) { const [i, n] = t.split('-').map((x) => parseInt(x, 36)); malla.fill(k + 1, i, i + (n || 1)); } });
  const quieto = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const suave = (p) => (p < .5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2), entre = (v, a, b) => Math.max(a, Math.min(b, v));
  const VIAJE = 900, SALTO = 300;

  // `etiquetas`: los cuatro letreros. `vetos()`: lo que no se tapa. `titulo()`: hasta dónde baja el título.
  window.creaMapaVPN = ({ caja, puntos, marca, trazo, tinte, etiquetas, vetos, titulo, nombre }) => {
    let W = 0, H = 0, e = { modo: 'nada' }, cam = null, sitio = null, viaje = null, sale = 0, cuadro = 0, colores = null, pintado = '';
    let P = 10, columnas = 0, filas = 0, col = null, marco = { x: 0, y: 0 };   // P: de punto a punto
    const capas = [puntos, marca].map((c, i) => ({ c, g: c.getContext('2d'), radio: [.236, .33][i], img: null, px: null }));
    // Un color de CSS, con sus mezclas, en los cuatro bytes de un píxel
    const gota = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const enPixel = (c) => { gota.clearRect(0, 0, 1, 1); gota.fillStyle = c; gota.fillRect(0, 0, 1, 1); return new Uint32Array(gota.getImageData(0, 0, 1, 1).data.buffer)[0]; };
    const color = (v) => { tinte.style.color = `var(${v})`; return getComputedStyle(tinte).color; };
    const tintas = () => (colores ||= { fondo: color('--tm-fondo'), marca: color('--vpn'), linea: color('--text-strong'), px: ['--tm-tierra', '--tm-luz', '--vpn'].map((v) => enPixel(color(v))) });
    const escala = () => (caja.classList.contains('chica') ? .82 : 1);

    function pintaMapa(encendidos, elegido) {
      const { x: cx, y: cy, lon, lat, esc } = cam, K = Math.cos(entre(lat, -60, 60) * Math.PI / 180) * esc, [tierra, luz, viva] = tintas().px;
      // Lo mismo que ya está pintado no se repite: mientras se trazan las líneas, el mapa no cambia.
      const clave = [lon, lat, esc, cx, cy, elegido, [...encendidos], e.modo === 'conecta' ? e.avance : '', tierra, viva].join('|');
      if (clave === pintado) return; pintado = clave;
      const suyo = num[elegido] || -1, luces = new Uint8Array(256), hasta = e.modo === 'conecta' ? e.avance * columnas : -1, [base, alta] = capas.map((x) => x.px);
      for (const c of encendidos) luces[num[c] || 0] = 1;
      for (let k = 0; k < columnas; k++) { const d = ((k + .5) * P - cx) / K; col[k] = d > 180 || d < -180 ? -1 : Math.floor(((lon + d + 180) % 360 + 360) % 360 / M.paso) % M.ancho; }
      base.fill(0); alta.fill(0);
      for (let j = 0, i = 0; j < filas; j++) {
        const fila = Math.floor((M.norte - lat + ((j + .5) * P - cy) / esc) / M.paso); if (fila < 0 || fila >= M.alto) { i += columnas; continue; }
        for (let k = 0; k < columnas; k++, i++) { const c = col[k] < 0 ? 0 : malla[fila * M.ancho + col[k]]; if (!c) continue; if (c === suyo) alta[i] = viva; else base[i] = luces[c] || k < hasta ? luz : tierra; }
      }
      for (const x of capas) x.g.putImageData(x.img, 0, 0);
    }
    // `p`: por qué salto va el dibujo, de 0 (solo el primer punto) al último.
    function pintaTrazo(p) {
      const g = trazo.getContext('2d'), t = tintas(), q = escala(); g.clearRect(marco.x, marco.y, W, H);
      if (!sitio) { for (const x of etiquetas) x.classList.remove('ver'); return; }
      const { nodos, curvas } = sitio, n = nodos.length, ultimo = e.modo === 'ruta' ? n - 1 : -1; g.lineCap = 'round';
      for (const [ancho, tinta] of [[9 * q, t.fondo], [2.5 * q, t.linea]]) for (let i = 0; i < n - 1; i++) {
        const a = entre(p - i, 0, 1); if (!a) continue;
        // Solo el trozo recorrido de la curva
        const A = nodos[i], B = nodos[i + 1], [mx, my] = R.control(A, B, curvas[i]), u = 1 - a, c1 = [A[0] * u + mx * a, A[1] * u + my * a], f = [u * u * A[0] + 2 * u * a * mx + a * a * B[0], u * u * A[1] + 2 * u * a * my + a * a * B[1]];
        g.strokeStyle = tinta; g.lineWidth = ancho; g.beginPath(); g.moveTo(...A); g.quadraticCurveTo(...c1, ...f); g.stroke();
      }
      nodos.forEach(([x, y], i) => {
        const hay = p >= i - .02; etiquetas[sitio.cuales[i]].classList.toggle('ver', hay); if (!hay) return;
        const redondo = (r, tinta) => { g.beginPath(); g.arc(x, y, r * q, 0, 6.2832); g.fillStyle = tinta; g.fill(); };
        if (i === ultimo) { redondo(17, t.fondo); redondo(11, t.marca); } else { redondo(9.4, t.linea); redondo(6.8, t.fondo); }
      });
    }

    function pinta() {
      cuadro = 0; if (W < 50 || H < 50 || !cam) return;
      const t = performance.now(); let sigue = false;
      if (viaje) {
        const p = Math.min(1, (t - viaje.t0) / VIAJE), k = suave(p), de = viaje.de, a = viaje.a, m = (x, y) => x + (y - x) * k;
        // Si va lejos, se aleja a mitad de camino.
        cam = p === 1 ? a : { lon: m(de.lon, a.lon), lat: m(de.lat, a.lat), x: m(de.x, a.x), y: m(de.y, a.y), esc: Math.exp(m(Math.log(de.esc), Math.log(a.esc))) * (1 - viaje.lejos * Math.sin(Math.PI * p)) };
        if (p < 1) { pintaMapa(new Set(), e.elegido); pide(); return; }
        viaje = null; sale = t;
      }
      const fin = sitio ? sitio.nodos.length - 1 : 0, p = sale === null ? fin : Math.min(fin, (t - sale) / SALTO); if (p < fin) sigue = true; else sale = null;
      pintaMapa(new Set((e.pasa || []).slice(0, Math.floor(p + 1.02))), e.elegido);
      pintaTrazo(p); if (sigue) pide();
    }
    const pide = () => { if (!cuadro) cuadro = requestAnimationFrame(pinta); };

    // Lo que hay que enseñar, colocado para esta ventana. `mueve`: con la animación o ya puesto.
    function coloca(mueve) {
      if (W < 50 || H < 50) return;
      const tu = C[e.tu] ? [e.tu] : [], paso = e.modo === 'ruta' ? [...tu, ...e.saltos] : e.modo === 'pais' ? [...tu, e.pais] : tu;
      let a = null; sitio = null;
      if (e.modo !== 'nada' && paso.length && paso.every((c) => C[c])) {
        if (e.modo === 'pais') a = R.camara(W, H, paso.map((c) => C[c]), titulo());
        else {
          // Cuál de los cuatro letreros lleva cada punto. Sin saber dónde estás, la ruta empieza en el primer salto.
          const cuales = e.modo === 'conecta' ? [0] : tu.length ? [0, 1, 2, 3] : [1, 2, 3], suyas = cuales.map((k) => etiquetas[k]);
          etiquetas.forEach((x, i) => { x.hidden = !cuales.includes(i); });
          paso.forEach((c, i) => { if (cuales[i]) suyas[i].firstChild.textContent = nombre(c); });
          sitio = R.coloca({ W, H, titulo: titulo(), vetos: vetos(), sitios: paso.map((c) => C[c]), letreros: suyas.map((x) => [x.offsetWidth, x.offsetHeight]) }); sitio.cuales = cuales; a = sitio.cam;
          // El lienzo de las líneas, solo del tamaño de la ruta
          const van = [...sitio.nodos, ...sitio.curvas.flatMap((k, i) => R.pasa(sitio.nodos[i], sitio.nodos[i + 1], k))], xs = van.map((q) => q[0]), ys = van.map((q) => q[1]), d = window.devicePixelRatio || 1;
          marco = { x: Math.floor(Math.min(...xs)) - 24, y: Math.floor(Math.min(...ys)) - 24 }; const w = Math.ceil(Math.max(...xs)) + 24 - marco.x, h = Math.ceil(Math.max(...ys)) + 24 - marco.y;
          trazo.width = Math.round(w * d); trazo.height = Math.round(h * d); trazo.style.cssText = `left:${marco.x}px;top:${marco.y}px;width:${w}px;height:${h}px`; trazo.getContext('2d').setTransform(d, 0, 0, d, -marco.x * d, -marco.y * d);
          suyas.forEach((x, i) => { x.style.transform = `translate(${Math.round(sitio.letreros[i].x)}px, ${Math.round(sitio.letreros[i].y)}px)`; });
        }
      } else a = cam || R.camara(W, H, [C[tu[0]] || C.fr], titulo());
      e.pasa = e.modo === 'ruta' || e.modo === 'conecta' ? paso.slice(0, e.modo === 'ruta' ? -1 : 1) : []; e.elegido = e.modo === 'ruta' ? e.saltos[2] : e.modo === 'pais' ? e.pais : '';
      if (!cam || !mueve || quieto()) { cam = a; viaje = null; sale = mueve && !quieto() ? performance.now() : null; }
      else {
        for (const x of etiquetas) x.classList.remove('ver'); trazo.getContext('2d').clearRect(marco.x, marco.y, W, H);
        const de = { ...cam }; while (de.lon - a.lon > 180) de.lon -= 360; while (de.lon - a.lon < -180) de.lon += 360;
        const grados = Math.hypot(de.lon - a.lon, de.lat - a.lat); viaje = { de, a, t0: performance.now(), lejos: grados > 25 ? .4 * Math.min(1, grados / 90) : 0 };
        if (grados < .5 && Math.abs(de.esc / a.esc - 1) < .02) { viaje = null; cam = a; sale = performance.now(); }
      }
      pide();
    }
    function mide() {
      const w = caja.clientWidth, h = caja.clientHeight; if (w === W && h === H) return;
      const antes = W; W = w; H = h; if (W < 50 || H < 50) return;
      caja.classList.toggle('chica', W < 1000 || H < 560);
      // De punto a punto, un número entero de píxeles de la pantalla: la máscara y la imagen no se descuadran.
      const d = window.devicePixelRatio || 1; pintado = ''; P = Math.max(1, Math.round(entre(W / 115, 8.6, 17) * d)) / d; columnas = Math.ceil(W / P); filas = Math.ceil(H / P); col = new Int32Array(columnas);
      for (const x of capas) {
        x.c.width = columnas; x.c.height = filas; x.img = new ImageData(columnas, filas); x.px = new Uint32Array(x.img.data.buffer);
        const r = P * x.radio, m = `radial-gradient(circle, #000 ${(r - .45 / d).toFixed(2)}px, transparent ${(r + .5 / d).toFixed(2)}px)`;
        x.c.style.cssText = `width:${columnas * P}px;height:${filas * P}px;-webkit-mask:${m} 0 0/${P}px ${P}px;mask:${m} 0 0/${P}px ${P}px`;
      }
      coloca(!antes && e.estrena); e.estrena = false;
    }
    new ResizeObserver(mide).observe(caja);
    new MutationObserver(() => { colores = null; pintado = ''; pide(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });   // cambio de tema
    let visto = '';
    return {
      /* { modo, tu, avance, saltos, pais }: 'conecta' (el mapa se enciende con el avance), 'pais' (se
         está probando), 'ruta' (los tres saltos) o 'nada'. */
      pon(x) {
        const clave = JSON.stringify([x.modo, x.tu, x.saltos, x.pais]), nuevo = clave !== visto, a = e.avance || 0; visto = clave;
        e = nuevo ? { ...x } : Object.assign(e, { avance: x.avance });
        if (!nuevo) { if (a !== e.avance) pide(); return; }
        if (W < 50) e.estrena = true; else coloca(true);
      },
      recoloca: () => coloca(false),
      ve: () => ({ modo: e.modo, quieto: !viaje && sale === null && !cuadro, nodos: sitio && sitio.nodos, letreros: sitio && sitio.letreros, esc: cam && cam.esc })
    };
  };
})();
