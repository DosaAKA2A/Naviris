/* ===== PALETA DE COMANDOS: CÓMO SE BUSCA (2026-12-21) =====
   La lógica de Ctrl+K: qué encaja con lo escrito y en qué orden. La pinta
   renderer/paleta.js. Cada elemento trae `titulo`, y si los tiene `url` y
   `claves` (otras palabras por las que se le puede encontrar).

   Todas las palabras escritas tienen que encajar, en cualquier orden, así
   «vid gat» encuentra «Vídeo de gatos». Una palabra encaja, de mejor a peor:
     · al empezar el título o una de sus palabras
     · en medio de una palabra, en las claves o en la dirección
     · por letras sueltas, solo en el título («yt» → YouTube). La primera letra
       tiene que empezar una palabra: si no, cualquier cosa encajaría con todo.
   Sin DOM, para poder probarlo (test/paleta.test.js). */
(function (raiz) {
  const LIMITE = 12;
  // Lo abierto y lo que se puede hacer va por delante de lo que ya se visitó.
  const PESO = { pestana: 40, accion: 28, marcador: 16, historial: 0 };

  /* Sin tildes y en minúsculas, letra por letra: el resultado mide lo mismo que
     el texto de partida y las posiciones sirven para marcar el original. */
  function llano(texto) {
    let r = '';
    for (const c of String(texto || '').normalize('NFC')) {
      const n = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      r += n.length === c.length ? n : c;
    }
    return r;
  }
  const esLetra = (c) => /[\p{L}\p{N}]/u.test(c || '');
  const empieza = (t, i) => i === 0 || !esLetra(t[i - 1]);

  // La mejor aparición de `p` en `t`: { nota, desde } o null.
  function trozo(p, t) {
    let i = t.indexOf(p);
    if (i === -1) return null;
    const primera = i;
    while (i !== -1 && !empieza(t, i)) i = t.indexOf(p, i + 1);
    if (i === -1) return { nota: 60, desde: primera };
    const entera = !esLetra(t[i + p.length]);
    return { nota: (i === 0 ? 100 : 88) + (entera ? 8 : 0), desde: i };
  }
  // Letras sueltas y en orden, sin alejarse demasiado: las posiciones o null.
  function sueltas(p, t) {
    if (p.length < 2) return null;
    // Primero, por iniciales: «cpd» → Cerrar las Pestañas Duplicadas.
    const inic = []; let k0 = 0;
    for (let i = 0; i < t.length && k0 < p.length; i++) if (t[i] === p[k0] && esLetra(t[i]) && empieza(t, i)) { inic.push(i); k0++; }
    if (k0 === p.length) return inic;
    for (let ini = t.indexOf(p[0]); ini !== -1; ini = t.indexOf(p[0], ini + 1)) {
      if (!empieza(t, ini)) continue;
      const pos = [ini];
      for (let k = 1, j = ini + 1; k < p.length && j < t.length && j - ini < p.length * 6; j++) if (t[j] === p[k]) { pos.push(j); k++; }
      if (pos.length === p.length) return pos;
    }
    return null;
  }

  // Deja un elemento listo para buscar en él (se hace una vez al abrir).
  const prepara = (it) => ({ it, t: llano(it.titulo), u: llano(String(it.url || '').replace(/^https?:\/\/(www\.)?/i, '')), c: llano(it.claves) });

  // { nota, marcas: [[desde, hasta]…] del título } o null si no encaja.
  function puntua(palabras, e) {
    let suma = 0; const marcas = [];
    for (const p of palabras) {
      const enTitulo = trozo(p, e.t);
      let nota = enTitulo ? enTitulo.nota : 0, marca = enTitulo ? [[enTitulo.desde, enTitulo.desde + p.length]] : [];
      const enClaves = e.c && trozo(p, e.c), enUrl = e.u && trozo(p, e.u);
      if (enClaves && enClaves.nota - 14 > nota) { nota = enClaves.nota - 14; marca = []; }
      if (enUrl && enUrl.nota - 18 > nota) { nota = enUrl.nota - 18; marca = []; }
      if (!nota) {
        const pos = sueltas(p, e.t);
        if (!pos) return null;
        nota = pos.every((i) => empieza(e.t, i)) ? 44 : Math.max(8, 40 - (pos[pos.length - 1] - pos[0] - p.length + 1) * 2);
        marca = pos.map((i) => [i, i + 1]);
      }
      suma += nota; marcas.push(...marca);
    }
    // Entre dos que encajan igual, el título corto es el que se buscaba.
    return { nota: suma / palabras.length - Math.min(10, e.t.length / 12), marcas: junta(marcas) };
  }
  function junta(marcas) {
    const r = [];
    for (const [a, b] of marcas.sort((x, y) => x[0] - y[0])) { const u = r[r.length - 1]; if (u && a <= u[1]) u[1] = Math.max(u[1], b); else r.push([a, b]); }
    return r;
  }

  /* `preparados`: la salida de prepara(). Devuelve hasta `limite` resultados
     { it, marcas }, sin repetir dirección: si una página está abierta y además
     en marcadores o en el historial, sale la pestaña. */
  function busca(preparados, consulta, limite = LIMITE) {
    const palabras = llano(consulta).split(/\s+/).filter(Boolean);
    if (!palabras.length) return [];
    const hallados = [];
    for (const e of preparados) {
      const r = puntua(palabras, e);
      if (r) hallados.push({ it: e.it, marcas: r.marcas, nota: r.nota + (PESO[e.it.tipo] || 0) + Math.min(12, e.it.extra || 0) });
    }
    hallados.sort((a, b) => b.nota - a.nota);
    const vistas = new Set(), abiertas = new Set(hallados.filter((h) => h.it.tipo === 'pestana').map((h) => h.it.url)), r = [];
    for (const h of hallados) {
      if (h.it.url && h.it.tipo !== 'pestana') { if (vistas.has(h.it.url) || abiertas.has(h.it.url)) continue; vistas.add(h.it.url); }
      r.push({ it: h.it, marcas: h.marcas });
      if (r.length >= limite) break;
    }
    return r;
  }

  const api = { llano, prepara, busca, LIMITE };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.naviPaleta = api;
})(typeof window !== 'undefined' ? window : globalThis);
