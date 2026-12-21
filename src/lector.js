/* ===== MODO LECTURA (2026-12-21) =====
   Saca el artículo de una página y lo vuelve a construir limpio.

   LA PÁGINA NO ES DE FIAR, así que su HTML no llega nunca a la interfaz:
     1. extrae() corre dentro de la página (en un mundo aislado, donde sus
        scripts no llegan) y devuelve solo DATOS: una lista de bloques con
        letras, y nada de HTML.
     2. sanea() mira esos datos en la interfaz como si vinieran de un enemigo:
        se queda con los tipos de la lista y con direcciones http(s), y corta
        lo que no cuadre o sea descomunal.
     3. construye() hace los elementos uno a uno con createElement y textContent.
   Así no hay forma de que pase un script, un manejador ni un estilo.

   Un bloque: { t: 'p'|'h2'|'h3'|'h4', h } · { t: 'ul'|'ol', li: [h…] } ·
   { t: 'cita', b: [bloques] } · { t: 'pre', x } · { t: 'img', s, a, p } ·
   { t: 'tabla', f: [[{ h, th }]] } · { t: 'hr' }.
   `h` es una lista de letras y trozos { t: 'b'|'i'|'code'|'sub'|'sup'|'a', h, u } o { t: 'br' }.

   pareceArticulo() y extrae() se mandan a la página como texto: no pueden usar
   nada de fuera de ellas. Pruebas: test/lector.test.js y test/e2e/lector.e2e.js. */
(function (raiz) {
  /* ¿Merece la pena ofrecer el botón? Rápido y prudente: varios párrafos largos,
     casi sin enlaces y juntos en el mismo sitio. Las portadas no cuentan. */
  function pareceArticulo() {
    if (!document.body || location.pathname === '/' && !location.search) return false;
    const FUERA = 'nav,aside,footer,form,[role=navigation],[role=complementary],[class*=comment],[id*=comment],[class*=comentario],[contenteditable=true],[aria-hidden=true]';
    const grupos = new Map(); let total = 0, n = 0;
    for (const p of [...document.querySelectorAll('p')].slice(0, 400)) {
      const largo = p.textContent.trim().length;
      if (largo < 80 || p.closest(FUERA) || !p.offsetHeight) continue;
      let enlaces = 0; for (const a of p.querySelectorAll('a')) enlaces += a.textContent.length;
      if (enlaces > largo * .5) continue;
      total += largo; n++;
      const casa = p.closest('article,main,[role=main],[itemprop=articleBody]') || (p.parentElement && p.parentElement.parentElement) || p.parentElement;
      grupos.set(casa, (grupos.get(casa) || 0) + largo);
    }
    const tipo = (document.querySelector('meta[property="og:type"]') || {}).content || '';
    const minimo = /article/i.test(tipo) || document.querySelector('[itemprop=articleBody]') ? 700 : 1400;
    return n >= 3 && total >= minimo && Math.max(...grupos.values()) >= total * .55;
  }

  function extrae() {
    const MALO = /(^|[-_\s])(comments?|comentarios?|disqus|share|sharing|compartir|social|related|relacionad[oa]s?|recommend\w*|recomendad[oa]s?|promo\w*|sponsor\w*|patrocinad[oa]s?|newsletter|suscri\w*|subscri\w*|sidebar|breadcrumbs?|pagination|cookies?|consent|banner|popup|modal|advert\w*|ads?|publicidad|toolbar|menu|footer|toc)([-_\s]|$)/i;
    const NUNCA = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'NAV', 'ASIDE', 'FOOTER', 'FORM', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'IFRAME', 'OBJECT', 'EMBED', 'CANVAS', 'SVG', 'VIDEO', 'AUDIO', 'DIALOG', 'LINK', 'META']);
    const EN_LINEA = new Set(['A', 'ABBR', 'B', 'BDI', 'BDO', 'BR', 'CITE', 'CODE', 'DATA', 'DEL', 'DFN', 'EM', 'FONT', 'I', 'INS', 'KBD', 'LABEL', 'MARK', 'Q', 'S', 'SAMP', 'SMALL', 'SPAN', 'STRONG', 'SUB', 'SUP', 'TIME', 'U', 'VAR', 'WBR']);
    const largo = (el) => el.textContent.trim().length;
    const deEnlaces = (el) => { let n = 0; for (const a of el.querySelectorAll('a')) n += a.textContent.trim().length; return n / Math.max(1, largo(el)); };
    const marcas = (el) => (typeof el.className === 'string' ? el.className : '') + ' ' + (el.id || '');
    const oculto = (el) => { try { return !el.checkVisibility({ visibilityProperty: true }); } catch { return false; } };
    function sobra(el) {
      const tag = el.tagName.toUpperCase();
      if (NUNCA.has(tag) || el.getAttribute('aria-hidden') === 'true' || /^(navigation|complementary|banner|contentinfo|dialog|search|menu)$/.test(el.getAttribute('role') || '')) return true;
      if (/^(ARTICLE|MAIN|BODY)$/.test(tag)) return false;
      return MALO.test(marcas(el)) || oculto(el);
    }

    // 1. Dónde está: el rincón de la página con más texto de verdad.
    const notas = new Map(); let total = 0; const buenos = [];
    for (const p of [...document.querySelectorAll('p,pre,blockquote,section,div')].slice(0, 8000)) {
      if (/^(SECTION|DIV)$/.test(p.tagName) && ![...p.childNodes].some((n) => n.nodeType === 3 && n.data.trim().length > 80)) continue;
      const n = largo(p);
      if (n < 25 || deEnlaces(p) > .5) continue;
      let malo = false; for (let e = p; e && e !== document.body; e = e.parentElement) if (sobra(e)) { malo = true; break; }
      if (malo) continue;
      const nota = 1 + (p.textContent.match(/[,،、，]/g) || []).length + Math.min(3, n / 100);
      total += n; buenos.push([p, n]);
      let e = p.parentElement;
      for (let salto = 0; e && salto < 3; salto++, e = e.parentElement) notas.set(e, (notas.get(e) || 0) + nota / (salto + 1));
    }
    let mejor = null, tope = 0;
    for (const [e, n] of notas) { const v = n * (1 - deEnlaces(e)); if (v > tope) { tope = v; mejor = e; } }
    if (!mejor) return null;
    // Un artículo partido en secciones: se sube hasta que entre casi todo el texto.
    const dentro = (e) => { let n = 0; for (const [p, l] of buenos) if (e.contains(p)) n += l; return n; };
    while (mejor !== document.body && !/^(ARTICLE|MAIN)$/.test(mejor.tagName) && dentro(mejor) < total * .7 && mejor.parentElement) mejor = mejor.parentElement;

    // 2. Se recorre y se apunta en bloques.
    let bloques = [], letras = 0, tramo = [];
    const TOPE_BLOQUES = 4000, TOPE_LETRAS = 2e6;
    const lleno = () => bloques.length > TOPE_BLOQUES || letras > TOPE_LETRAS;
    const hayTexto = (h) => h.some((x) => (typeof x === 'string' ? x.trim() : x.t !== 'br' && hayTexto(x.h || [])));
    function enLinea(nodo, r) {
      for (const n of nodo.childNodes) {
        if (n.nodeType === 3) { const x = n.data.replace(/\s+/g, ' '); if (x) { r.push(x); letras += x.length; } continue; }
        if (n.nodeType !== 1 || sobra(n)) continue;
        const tag = n.tagName.toUpperCase();
        if (tag === 'BR') { r.push({ t: 'br' }); continue; }
        if (tag === 'IMG' || tag === 'PICTURE') continue;
        const t = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', CITE: 'i', CODE: 'code', KBD: 'code', SAMP: 'code', SUB: 'sub', SUP: 'sup', A: 'a' }[tag];
        if (!t) { enLinea(n, r); continue; }
        const h = []; enLinea(n, h);
        if (h.length) r.push(t === 'a' ? { t, h, u: String(n.href || '') } : { t, h });
      }
      return r;
    }
    function cierra() {
      while (tramo.length && (tramo[0].t === 'br' || tramo[0] === ' ')) tramo.shift();
      while (tramo.length && (tramo[tramo.length - 1].t === 'br' || tramo[tramo.length - 1] === ' ')) tramo.pop();
      if (hayTexto(tramo)) bloques.push({ t: 'p', h: tramo });
      tramo = [];
    }
    function imagen(im, pie) {
      const s = im.currentSrc || im.src || im.dataset.src || im.dataset.lazySrc || '';
      const real = /^data:/.test(s) && im.dataset.src ? im.dataset.src : s;
      const w = im.naturalWidth || Number(im.getAttribute('width')) || 0, h = im.naturalHeight || Number(im.getAttribute('height')) || 0;
      if (!real || w && w < 120 || h && h < 80) return;
      let url = ''; try { url = new URL(real, document.baseURI).href; } catch { return; }
      if (bloques.some((b) => b.t === 'img' && b.s === url)) return;
      bloques.push({ t: 'img', s: url, a: im.alt || '', p: pie || '' });
    }
    // Lo de dentro de un elemento, en su propia lista (las citas).
    function aparte(el) { const b = bloques, t = tramo; bloques = []; tramo = []; visita(el); cierra(); const r = bloques; bloques = b; tramo = t; return r; }
    function visita(el) {
      for (const n of el.childNodes) {
        if (lleno()) return;
        if (n.nodeType === 3) { const x = n.data.replace(/\s+/g, ' '); if (x) { tramo.push(x); letras += x.length; } continue; }
        if (n.nodeType !== 1 || sobra(n)) continue;
        const tag = n.tagName.toUpperCase();
        if (EN_LINEA.has(tag) && !n.querySelector('p,div,ul,ol,figure,img,h1,h2,h3,h4,table,pre,blockquote')) { enLinea({ childNodes: [n] }, tramo); continue; }
        if (tag === 'IMG') { cierra(); imagen(n); continue; }
        if (EN_LINEA.has(tag)) { visita(n); continue; }
        cierra();
        if (/^H[1-6]$/.test(tag)) { const h = enLinea(n, []); if (hayTexto(h)) bloques.push({ t: tag < 'H3' ? 'h2' : tag === 'H3' ? 'h3' : 'h4', h }); }
        else if (tag === 'UL' || tag === 'OL') {
          if (deEnlaces(n) > .7 && largo(n) < 900) continue;   // un menú o «te puede interesar»
          const li = [...n.querySelectorAll('li')].filter((x) => !sobra(x)).slice(0, 500).map((x) => { const c = x.cloneNode(false); for (const k of x.childNodes) if (!/^(UL|OL)$/.test(k.tagName || '')) c.append(k.cloneNode(true)); return enLineaPlana(c); }).filter(hayTexto);
          if (li.length) bloques.push({ t: tag.toLowerCase(), li });
        }
        else if (tag === 'PRE') { const x = n.textContent.replace(/\s+$/, ''); if (x.trim()) { bloques.push({ t: 'pre', x }); letras += x.length; } }
        else if (tag === 'BLOCKQUOTE') { const b = aparte(n); if (b.length) bloques.push({ t: 'cita', b }); }
        else if (tag === 'HR') bloques.push({ t: 'hr' });
        else if (tag === 'FIGURE') {
          const im = n.querySelector('img'), pie = n.querySelector('figcaption');
          if (im) imagen(im, pie ? pie.textContent.replace(/\s+/g, ' ').trim() : ''); else visita(n);
        }
        else if (tag === 'TABLE' && !n.querySelector('table') && n.rows.length > 1 && n.rows[0].cells.length > 1) {
          bloques.push({ t: 'tabla', f: [...n.rows].slice(0, 300).map((f) => [...f.cells].slice(0, 20).map((c) => ({ h: enLinea(c, []), th: c.tagName === 'TH' }))) });
        }
        else { visita(n); cierra(); }
      }
    }
    // El texto de una copia suelta: ahí no se puede mirar si algo se ve, solo su etiqueta.
    function enLineaPlana(el) {
      const r = [];
      for (const n of el.childNodes) {
        if (n.nodeType === 3) { const x = n.data.replace(/\s+/g, ' '); if (x) { r.push(x); letras += x.length; } continue; }
        if (n.nodeType !== 1 || NUNCA.has(n.tagName.toUpperCase())) continue;
        const t = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', CODE: 'code', KBD: 'code', SUB: 'sub', SUP: 'sup', A: 'a' }[n.tagName], h = enLineaPlana(n);
        if (n.tagName === 'BR') r.push({ t: 'br' }); else if (t && h.length) r.push(t === 'a' ? { t, h, u: String(n.href || '') } : { t, h }); else r.push(...h);
      }
      return r;
    }
    visita(mejor); cierra();

    // 3. Título, autor y sitio.
    const meta = (...n) => { for (const k of n) { const m = document.querySelector(`meta[property="${k}"],meta[name="${k}"]`); if (m && m.content.trim()) return m.content.trim(); } return ''; };
    const limpio = (s) => String(s || '').replace(/\s+/g, ' ').trim();
    const h1 = [...document.querySelectorAll('h1')].filter((h) => limpio(h.textContent) && !oculto(h));
    const titulo = h1.length === 1 ? limpio(h1[0].textContent) : limpio(meta('og:title') || (h1[0] || {}).textContent || document.title);
    const plano = (h) => h.map((x) => (typeof x === 'string' ? x : plano(x.h || []))).join('');
    // El título ya va arriba: no se repite dentro.
    const i = bloques.slice(0, 6).findIndex((b) => /^h/.test(b.t) && b.h && limpio(plano(b.h)) === titulo);
    if (i !== -1) bloques.splice(i, 1);
    const autor = limpio(meta('author', 'article:author', 'parsely-author')) || limpio((document.querySelector('[rel=author],[itemprop=author],.byline') || {}).textContent);
    return { titulo, autor: /^https?:/.test(autor) ? '' : autor, sitio: limpio(meta('og:site_name')), fecha: meta('article:published_time', 'date') || (document.querySelector('article time[datetime],time[pubdate]') || { getAttribute: () => '' }).getAttribute('datetime') || '',
      idioma: document.documentElement.lang || '', rtl: getComputedStyle(mejor).direction === 'rtl', bloques };
  }

  /* ===== En la interfaz ===== */
  const TEXTO = new Set(['p', 'h2', 'h3', 'h4']), TROZO = new Set(['b', 'i', 'code', 'sub', 'sup', 'a']);
  const cadena = (x, tope) => (typeof x === 'string' ? x.slice(0, tope) : '');
  function direccion(x) { try { const u = new URL(x); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href.slice(0, 4000) : ''; } catch { return ''; } }

  // Los datos tal y como tienen que ser, o null si no hay artículo.
  function sanea(d, pagina) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.bloques)) return null;
    let quedan = 2e6, nodos = 60000;
    const letras = (x) => { const s = cadena(x, quedan); quedan -= s.length; return s; };
    const sinAncla = (u) => u.split('#')[0];
    function linea(h, hondo = 0) {
      const r = [];
      if (!Array.isArray(h) || hondo > 8) return r;
      for (const x of h) {
        if (--nodos < 0 || quedan <= 0) break;
        if (typeof x === 'string') { const s = letras(x); if (s) r.push(s); continue; }
        if (!x || typeof x !== 'object') continue;
        if (x.t === 'br') { r.push({ t: 'br' }); continue; }
        const dentro = linea(x.h, hondo + 1);
        if (!TROZO.has(x.t)) { r.push(...dentro); continue; }
        if (!dentro.length) continue;
        if (x.t !== 'a') { r.push({ t: x.t, h: dentro }); continue; }
        // Un enlace sin dirección buena, o a un punto de la misma página, se queda en texto.
        const u = direccion(x.u);
        if (u && !(u.includes('#') && sinAncla(u) === sinAncla(String(pagina || '')))) r.push({ t: 'a', h: dentro, u }); else r.push(...dentro);
      }
      return r;
    }
    function lista(bs, hondo = 0) {
      const r = [];
      if (!Array.isArray(bs) || hondo > 4) return r;
      for (const b of bs.slice(0, 5000)) {
        if (!b || typeof b !== 'object' || --nodos < 0 || quedan <= 0) continue;
        if (TEXTO.has(b.t)) { const h = linea(b.h); if (h.length) r.push({ t: b.t, h }); }
        else if (b.t === 'ul' || b.t === 'ol') { const li = (Array.isArray(b.li) ? b.li.slice(0, 500) : []).map((x) => linea(x)).filter((x) => x.length); if (li.length) r.push({ t: b.t, li }); }
        else if (b.t === 'cita') { const dentro = lista(b.b, hondo + 1); if (dentro.length) r.push({ t: 'cita', b: dentro }); }
        else if (b.t === 'pre') { const x = letras(b.x); if (x) r.push({ t: 'pre', x }); }
        else if (b.t === 'img') { const s = direccion(b.s); if (s) r.push({ t: 'img', s, a: cadena(b.a, 500), p: cadena(b.p, 1000) }); }
        else if (b.t === 'tabla') { const f = (Array.isArray(b.f) ? b.f.slice(0, 300) : []).filter(Array.isArray).map((c) => c.slice(0, 20).map((x) => ({ h: linea(x && x.h), th: !!(x && x.th) }))); if (f.length) r.push({ t: 'tabla', f }); }
        else if (b.t === 'hr') r.push({ t: 'hr' });
      }
      return r;
    }
    const bloques = lista(d.bloques);
    const palabras = cuentaPalabras(bloques);
    if (palabras < 60) return null;
    const cuando = new Date(cadena(d.fecha, 40));
    return { titulo: cadena(d.titulo, 400) || 'Sin título', autor: cadena(d.autor, 120), sitio: cadena(d.sitio, 80), fecha: d.fecha && !isNaN(cuando) ? cuando.toISOString() : '',
      idioma: /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(d.idioma || '') ? d.idioma : '', rtl: d.rtl === true, bloques, palabras };
  }

  const textoDe = (h) => h.map((x) => (typeof x === 'string' ? x : x.t === 'br' ? ' ' : textoDe(x.h))).join('');
  function textoDeBloque(b) {
    if (b.h) return textoDe(b.h);
    if (b.li) return b.li.map(textoDe).join('. ');
    if (b.b) return b.b.map(textoDeBloque).join(' ');
    return '';   // código, tablas e imágenes no se leen en voz alta
  }
  const cuentaPalabras = (bs) => bs.reduce((n, b) => n + (textoDeBloque(b).match(/[\p{L}\p{N}]+/gu) || []).length, 0);
  // A 230 palabras por minuto, lo que lee una persona adulta en pantalla.
  const minutos = (palabras) => Math.max(1, Math.round(palabras / 230));

  /* Lo que se le da a la voz de una vez: frases enteras y sin pasar de `tope`.
     Con un párrafo largo de golpe algunas voces de Windows se cortan a medias. */
  function frases(texto, tope = 220) {
    const r = [];
    for (let f of String(texto).replace(/\s+/g, ' ').trim().split(/(?<=[.!?…:;。！？])\s+/)) {
      while (f.length > tope) { let c = f.lastIndexOf(', ', tope); if (c < 40) c = f.lastIndexOf(' ', tope); if (c < 1) c = tope - 1; r.push(f.slice(0, c + 1).trim()); f = f.slice(c + 1); }
      if (!f.trim()) continue;
      const u = r.length - 1;
      if (u >= 0 && r[u].length + f.length < 60) r[u] += ' ' + f; else r.push(f);
    }
    return r;
  }

  /* Los elementos, hechos uno a uno. Los enlaces NO llevan href: la interfaz no
     puede navegar; quien los pulsa lo decide `alEnlace(url, evento)`. */
  function construye(doc, datos, { alEnlace = () => {} } = {}) {
    const el = (tag, cls) => { const e = doc.createElement(tag); if (cls) e.className = cls; return e; };
    const NOMBRE = { b: 'strong', i: 'em', code: 'code', sub: 'sub', sup: 'sup' };
    function pon(e, h) {
      for (const x of h) {
        if (typeof x === 'string') { e.append(x); continue; }
        if (x.t === 'br') { e.append(el('br')); continue; }
        if (x.t !== 'a') { e.append(pon(el(NOMBRE[x.t]), x.h)); continue; }
        const a = pon(el('a'), x.h);
        a.setAttribute('role', 'link'); a.tabIndex = 0; a.title = x.u;
        a.addEventListener('click', (ev) => alEnlace(x.u, ev));
        a.addEventListener('auxclick', (ev) => { if (ev.button === 1) alEnlace(x.u, ev); });
        a.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') alEnlace(x.u, ev); });
        e.append(a);
      }
      return e;
    }
    function uno(b) {
      if (b.h) return pon(el(b.t), b.h);
      if (b.li) { const l = el(b.t); for (const h of b.li) l.append(pon(el('li'), h)); return l; }
      if (b.t === 'cita') { const c = el('blockquote'); c.append(...b.b.map(uno)); return c; }
      if (b.t === 'pre') { const p = el('pre'); p.textContent = b.x; return p; }
      if (b.t === 'hr') return el('hr');
      if (b.t === 'img') {
        const f = el('figure'), im = el('img'); im.alt = b.a; im.dataset.de = b.s; f.append(im);
        if (b.p) { const c = el('figcaption'); c.textContent = b.p; f.append(c); }
        return f;
      }
      const caja = el('div', 'lec-tabla'), t = el('table');
      for (const fila of b.f) { const tr = el('tr'); for (const c of fila) tr.append(pon(el(c.th ? 'th' : 'td'), c.h)); t.append(tr); }
      caja.append(t); return caja;
    }
    return datos.bloques.map(uno);
  }

  const api = { pareceArticulo, extrae, sanea, minutos, frases, textoDeBloque, construye };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.naviLector = api;
})(typeof window !== 'undefined' ? window : globalThis);
