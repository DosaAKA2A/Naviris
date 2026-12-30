/* El panel de AutoClaim, «dos asientos» (Dosa lo eligió el 2026-12-28 entre seis prototipos que se tocaban).
   Un canal que reclama es una cara sentada en su hueco, con el aro encendido. Con uno, el asiento va en el
   centro; cuando llega otro, el primero le hace sitio. La etiqueta del aro, si es gris, dice cómo está puesto;
   si es blanca, es el botón de lo que toca. Tocar la cara abre lo suyo; sacarla de su asiento la apaga; soltar
   otra encima la sustituye. El historial son las mismas caras, vistas de más lejos.
   Aquí solo se dibuja: qué reclama y cómo está en herramientas.js. */

// Enciende el botón del riel si hay canales reclamando y, si el panel está abierto, lo pone al día.
function updateLootUI() {
  els.sbLoot.classList.toggle('collecting', tabs.some((t) => t.autoLoot));
  if (!els.lootPanel.classList.contains('hidden')) panelClaim.pide();
}
function toggleLootPanel(force, teclado = false) {
  const estaba = !els.lootPanel.classList.contains('hidden'), abre = force !== undefined ? force : !estaba;
  if (abre && estaba) { panelClaim.pide(); return; }
  if (abre) closeRightPanels();
  els.lootPanel.classList.toggle('hidden', !abre); els.sbLoot.classList.toggle('open', abre);
  if (abre) panelClaim.abre(teclado); else panelClaim.cierra();
}
els.sbLoot.addEventListener('click', (e) => toggleLootPanel(undefined, !e.detail));

const panelClaim = (() => {
  const panel = els.lootPanel, $ = (s, e = panel) => e.querySelector(s), $$ = (s, e = panel) => [...e.querySelectorAll(s)];
  const cuerpo = $('.ac-cuerpo'), tapa = $('.ac-tapa'), sombra = $('.ac-sombra'), escenario = $('.ac-escenario'), frase = $('.ac-frase'), opciones = $('.ac-opciones');
  const historial = $('.ac-historial'), lista = $('.ac-lista'), total = $('.ac-total'), voz = $('.ac-voz');
  const poco = matchMedia('(prefers-reduced-motion: reduce)');
  const ui = { abierta: null, historial: false, borrado: null, teclado: false };   // lo único que no sabe el resto de Naviris

  /* ---------- Lo que hay: sale de las pestañas ---------- */
  // Un canal en dos cuentas (contenedores) son dos fichas, así que se reconocen por el canal y la cuenta. Sin
  // canal (se ha ido a la portada con el AutoClaim puesto), por la pestaña.
  const claveDe = (t) => { const c = canalTwitch(t.url); return c ? c + '|' + particionDeTab(t) : '@' + t.id; };
  function silla(t, reclama) {
    const canal = canalTwitch(t.url), titulo = canalClaim(t);
    const q = { clave: claveDe(t), canal, nombre: !canal ? 'Twitch' : titulo && titulo !== t.url && !/^twitch$/i.test(titulo) ? titulo : canal, tab: t, s: null };
    if (reclama) { const n = t.twitchClaims || 0, drops = Math.min(n, t.twitchDrops || 0); q.s = { cofres: n - drops, drops, modo: t.lowRes ? 'fondo' : 'viendo', vista: tabALaVista(t), rechazado: !!t.claimRechazado }; }
    return q;
  }
  /* Qué pasa con lo que tienes delante. 'aqui': ya reclama. 'repetido': ese canal reclama en OTRA pestaña.
     'libre': se puede encender. 'lleno': ya hay dos, toca elegir. 'fuera': no es un canal de Twitch. */
  function mira() {
    const t = activeTab(), ses = sesionesClaim(), d = t && t.kind === 'web' && canalTwitch(t.url) ? silla(t, false) : null;
    const sit = ses.includes(t) ? 'aqui' : !d ? 'fuera' : ses.some((s) => mismoCanal(s, t)) ? 'repetido' : ses.length >= MAX_CLAIM ? 'lleno' : 'libre';
    return { d, sit, ses: ses.map((s) => silla(s, true)) };
  }
  const lleva = (s) => s.cofres + s.drops;
  const duracion = (t) => { const m = Math.floor(Math.max(0, Date.now() - (t.lootStart || Date.now())) / 60000), h = Math.floor(m / 60); return h ? h + ' h ' + (m % 60) + ' min' : m ? m + ' min' : ''; };

  /* ---------- Lo que se ha ganado ---------- */
  const deCanal = (l) => (l.channel || '').replace(/^(www\.)?twitch\.tv\/?/, '').toLowerCase();
  const totales = () => { const drops = loot.filter((l) => l.kind === 'drop').length; return { cofres: loot.length - drops, drops }; };
  function porCanal() {   // el último en ganar algo, primero. Canal '': cayó con dos a la vez y no se sabe en cuál
    const g = new Map();
    for (const l of loot) {
      const k = deCanal(l); if (!g.has(k)) g.set(k, { canal: k, cofres: 0, saldo: null, drops: [] }); const c = g.get(k);
      if (l.kind === 'drop') c.drops.push(l); else { c.cofres++; if (typeof l.balance === 'number') c.saldo = Math.max(c.saldo || 0, l.balance); }
    }
    return [...g.values()];
  }
  function cuando(t) {
    const d = new Date(t), dias = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5), hora = d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
    return dias === 0 ? 'hoy, ' + hora : dias === 1 ? 'ayer, ' + hora : d.toLocaleDateString('es', { day: 'numeric', month: 'short' });
  }

  /* ---------- Las caras ----------
     La foto y el nombre de un canal son públicos: los da la página de Twitch que haya abierta (webview-preload) y
     se guarda la dirección, para el historial. Mientras no esté, su inicial. */
  const DE_TWITCH = /^https:\/\/static-cdn\.jtvnw\.net\/[\w./%-]{1,300}$/;
  let caras = store.get('naviris.claimCaras', {}); if (!caras || typeof caras !== 'object') caras = {};
  const pedidas = new Set();
  function pideCaras() {
    const faltan = [...new Set([...mira().ses, mira().d].filter(Boolean).map((q) => q.canal).concat(ui.historial ? loot.map(deCanal) : []))].filter((c) => c && !caras[c] && !pedidas.has(c)).slice(0, 90);
    const wv = faltan.length && tabs.find((t) => t.webview && !t.asleep && /(^|\.)twitch\.tv$/.test(hostOf(t.url)))?.webview;
    if (!wv) return;
    try { wv.send('naviris-caras', faltan); for (const c of faltan) pedidas.add(c); } catch { /* aún sin cargar: la próxima vez */ }
  }
  function ponCaras(l) {
    for (const x of Array.isArray(l) ? l : []) if (x && typeof x.canal === 'string' && DE_TWITCH.test(x.foto)) caras[x.canal.toLowerCase()] = { f: x.foto, n: String(x.nombre || '').slice(0, 60) };
    caras = Object.fromEntries(Object.entries(caras).slice(-300));
    if (!IS_PRIVATE) store.set('naviris.claimCaras', caras);
    for (const f of fichas.values()) f.ponCara(); firma = null; pide();
  }
  const cara = (canal, nombre, px) => { const c = caras[canal]; return c ? `<img src="${escapeHtml(px ? c.f.replace(/\d+x\d+(\.\w+)$/, px + 'x' + px + '$1') : c.f)}" alt="" draggable="false">` : `<span class="ac-inicial">${escapeHtml((nombre || canal || '?')[0].toUpperCase())}</span>`; };

  const icono = (k, clase = '') => window.icon(k).replace('<svg ', `<svg class="${clase}" `);
  const miles = new Intl.NumberFormat('es-ES', { useGrouping: 'always' });
  const uds = (n, u) => u + (n === 1 ? '' : 's'), cuenta = (n, u) => miles.format(n) + ' ' + uds(n, u);
  const botin = (c, d) => [c || !d ? cuenta(c, 'cofre') : '', d ? cuenta(d, 'drop') : ''].filter(Boolean).join(' y ');

  /* ---------- Muelles: todo lo que se mueve sale de aquí, así se puede agarrar o cambiar de idea a mitad de camino ---------- */
  const vivos = new Set(); let pedido = 0, antes = 0, seco = true;   // seco: el primer pintado, sin animar nada
  class Muelle {
    constructor(x, eps = .04) { this.x = this.fin = x; this.v = 0; this.eps = eps; this.w = 16; this.z = 1; }
    // resp: lo que tarda en llegar (s). amor: 1 se posa sin pasarse, menos rebota. v: la velocidad con la que lo sueltas
    a(fin, { resp = .38, amor = 1, v } = {}) {
      if (seco || poco.matches) return this.pon(fin);
      if (v !== undefined) this.v = v;
      else if (fin === this.fin && vivos.has(this)) return;   // ya va hacia allí: se le deja seguir a su aire
      this.fin = fin; this.w = 2 * Math.PI / resp; this.z = amor;
      if (Math.abs(this.x - fin) > this.eps || Math.abs(this.v) > this.eps * 12) { vivos.add(this); pideCuadro(); }
    }
    empuja(v, como) { if (seco || poco.matches) return; this.v = v; this.a(this.fin, { ...como, v }); }
    pon(x) { this.x = this.fin = x; this.v = 0; vivos.delete(this); pideCuadro(); }
    paso(t) {   // solución exacta del muelle amortiguado: no depende de los cuadros por segundo
      const d = this.x - this.fin, { w, z } = this;
      if (z < 1) {
        const q = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * t), c = Math.cos(q * t), s = Math.sin(q * t), b = (this.v + z * w * d) / q;
        this.x = this.fin + e * (d * c + b * s); this.v = e * ((b * q - z * w * d) * c - (d * q + z * w * b) * s);
      } else { const e = Math.exp(-w * t), b = this.v + w * d; this.x = this.fin + (d + b * t) * e; this.v = (b - w * (d + b * t)) * e; }
      if (Math.abs(this.x - this.fin) < this.eps && Math.abs(this.v) < this.eps * 12) { this.x = this.fin; this.v = 0; return true; }
    }
  }
  function pideCuadro() { if (!pedido) pedido = requestAnimationFrame(cuadro); }
  function cuadro(t) {
    pedido = 0; const dt = antes ? Math.min(.05, (t - antes) / 1000) : 1 / 60; antes = t;
    for (const s of vivos) if (s.paso(dt)) vivos.delete(s);
    if (mano) sigue();
    dibuja();
    if (vivos.size) pideCuadro(); else { antes = 0; posado(); }   // quieto, no gasta nada
  }

  /* ---------- Textos que cambian: el viejo sale por arriba y el nuevo entra por debajo ---------- */
  function muda(el, clave, html, { clase = '', estilo = '', dy = 7 } = {}) {
    clave = String(clave); if (el.dataset.k === clave) return el.lastElementChild;
    const viejas = [...el.children], calla = seco || el.dataset.k === undefined, y = poco.matches ? 0 : dy;
    const n = document.createElement('span'); n.className = 'ac-capa ' + clase; n.innerHTML = html; n.style.cssText = estilo; el.append(n); el.dataset.k = clave;
    if (calla) { viejas.forEach((x) => x.remove()); return n; }
    n.animate([{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }], { duration: 220, delay: 60, fill: 'backwards', easing: 'cubic-bezier(.23,1,.32,1)' });
    for (const x of viejas) if (!x.dataset.sale) {
      x.dataset.sale = 1; x.inert = true; x.setAttribute('aria-hidden', 'true');
      x.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${-y}px)` }], { duration: 110, easing: 'ease-out', fill: 'forwards' }).onfinish = () => x.remove();
    }
    return n;
  }
  const funde = (el, duration = 200, delay = 0) => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration, delay, fill: 'backwards', easing: 'ease-out' });

  /* ---------- Una ficha: el asiento, la cara y lo que dice ---------- */
  const R = 74, PAR = 64 / 74;                                                      // radio del asiento, y cuánto encoge cuando hay dos
  const TAM = { viendo: 1, fondo: .86, espera: .6, bandeja: 76 / 124, vacio: 1 };   // tamaño de la cara según cómo esté
  const EN_MANO = .7, EN_MANO_CHICA = .66, MINI = 40 / 124;
  const LEMA = { apaga: 'Suelta<br>para apagar', enciende: 'Suelta aquí<br>para encender', vacio: 'Entra en<br>un canal<br>de Twitch' };
  const fichas = new Map(), lado = new Map(); let ids = 0;   // clave -> ficha; clave -> 0 izquierda, 1 derecha
  class Ficha {
    constructor(q) {
      const g = 'ac-aro' + (++ids), el = this.el = document.createElement('div'), arcos = '<path pathLength="100" d="M74 144A70 70 0 0 1 74 4"/><path pathLength="100" d="M74 144A70 70 0 0 0 74 4"/>';
      Object.assign(this, { clave: q.clave, estado: '', q, nueva: true });
      el.className = 'ac-ficha nueva'; if (q.canal) el.dataset.canal = q.canal;
      el.innerHTML = `
        <button class="ac-plato"><span class="ac-hueco"></span><span class="ac-lema"></span><span class="ac-onda"></span>
          <svg class="ac-aro" viewBox="0 0 148 148" aria-hidden="true"><defs><linearGradient id="${g}" gradientUnits="userSpaceOnUse" x1="20" y1="128" x2="128" y2="20"><stop offset="0" style="stop-color:var(--aro-1)"/><stop offset=".55" style="stop-color:var(--aro-2)"/><stop offset="1" style="stop-color:var(--aro-3)"/></linearGradient></defs>
            <g class="ac-pista">${arcos}</g><g class="ac-luz" stroke="url(#${g})">${arcos}</g></svg></button>
        <div class="ac-cara"><span class="ac-foto"></span><div class="ac-velo"></div></div>
        <div class="ac-pil"><button class="ac-pildora"></button></div>
        <div class="ac-pie"><div class="ac-nombre"></div><div class="ac-lleva ac-muda"></div></div>`;
      for (const k of ['plato', 'cara', 'pil', 'pildora', 'pie', 'nombre', 'lleva', 'onda', 'lema', 'luz', 'foto']) this[k] = $('.ac-' + k, el);
      this.ponCara();
      this.x = new Muelle(160); this.y = new Muelle(126); this.k = new Muelle(1, .0004);                                      // dónde está el asiento
      this.ox = new Muelle(0); this.oy = new Muelle(0); this.s = new Muelle(.4, .0004); this.ap = new Muelle(1, .0004);      // la cara respecto a él, y el apretón
      el.addEventListener('pointerdown', (e) => { if (e.target.closest('.ac-plato, .ac-cara')) agarra(this, e); });
      el.addEventListener('pointermove', arrastra); el.addEventListener('pointerup', (e) => suelta(e));
      for (const ev of ['pointercancel', 'lostpointercapture']) el.addEventListener(ev, (e) => suelta(e, true));
      this.plato.onclick = (e) => { if (!e.detail) this.toca(true); };   // teclado y lectores de pantalla; el ratón va por pointerup
      this.pildora.onclick = (e) => (this.haz ? this.haz() : this.toca(!e.detail));
      this.pie.onclick = (e) => { if (this.q.s && !e.target.closest('button')) this.toca(false); };
      for (const c of [this.plato, this.cara]) { c.onpointerenter = () => this.asoma(true); c.onpointerleave = () => this.asoma(false); }
      escenario.insertBefore(el, frase);
    }
    ponCara() { const h = cara(this.q.canal, this.q.nombre); if (h !== this.html) { this.html = h; this.foto.innerHTML = h; const i = this.foto.querySelector('img'); if (i) i.onerror = () => { this.foto.innerHTML = `<span class="ac-inicial">${escapeHtml((this.q.nombre || '?')[0].toUpperCase())}</span>`; }; } }
    get tam() { return TAM[this.estado] + (this.estado === 'espera' && this.sobre ? .045 : 0); }
    asoma(si) { this.sobre = si; if (this.estado === 'espera' && !mano) this.s.a(this.tam, { resp: .3, amor: .8 }); }
    // Tocar la cara: si está apagada, la enciende; si ya reclama, abre lo suyo
    toca(teclado) {
      ui.teclado = teclado;
      if (this.estado === 'espera') activateAutoLoot(this.q.tab, 'viendo');
      else if (this.estado === 'bandeja') { const p = sentadas(); p.forEach((f, i) => bota(f.pildora, 1.12, i * 90)); if (teclado) p[0]?.pildora.focus(); }
      else if (this.estado === 'vacio') { if (this.haz) bota(this.pildora, 1.08); else bota(this.lema, 1.05); }
      else { ui.abierta = ui.abierta === this.clave ? null : this.clave; pinta(); }
    }
    late(tipo = '', delay = 0) {
      this.onda.className = 'ac-onda ' + tipo;
      this.onda.animate(poco.matches ? [{ opacity: .5 }, { opacity: 0 }] : [{ transform: 'scale(1)', opacity: .65 }, { transform: 'scale(1.13)', opacity: 0 }], { duration: 760, delay, easing: 'cubic-bezier(.2,.7,.3,1)' });
    }
    // Cae un cofre o un drop: el aro late, la cara da un botecito y la etiqueta lo cuenta un momento
    celebra(tipo, nombre) {
      const n = this.novedad?.tipo === tipo ? this.novedad.n + 1 : 1;
      this.novedad = { tipo, nombre, n, t: '+' + cuenta(n, tipo) }; clearTimeout(this.reloj);
      this.reloj = setTimeout(() => { this.novedad = null; pide(); }, tipo === 'drop' ? 3200 : 1900);
      this.late(tipo); this.ap.empuja(1.5, { resp: .34, amor: .5 });
    }
    // El asiento ya está en su sitio y solo viaja la cara
    salta(p) {
      const t = this.k.x * this.s.x; this.ox.pon(this.ox.x + this.x.x - p.x); this.oy.pon(this.oy.x + this.y.x - p.y);
      this.x.pon(p.x); this.y.pon(p.y); this.k.pon(p.k); this.s.pon(t / p.k); funde(this.pie, 200, 170); funde(this.pil, 200, 170);
    }
    vete() {
      if (this.yendose) return;
      this.yendose = true; this.el.inert = true; this.el.classList.add('se-va'); this.el.classList.remove('en-mano', 'fuera', 'abierta');
      const v = this.tirada; if (v) { this.ox.a(this.ox.x + v.x * .12, { v: v.x, resp: .4 }); this.oy.a(this.oy.x + v.y * .12, { v: v.y, resp: .4 }); }
      this.s.a(this.s.x * .72, { resp: .3 });
      setTimeout(() => { if (this.yendose) { this.el.remove(); if (fichas.get(this.clave) === this) fichas.delete(this.clave); } }, 190);
    }
    dibuja() {
      const { x, y, k, ox, oy, s, ap } = this, kk = k.x * ap.x, borde = R * k.x + (1 - k.x) * 7.4;
      this.el.style.transform = `translate(${x.x}px,${y.x}px)`;
      this.plato.style.transform = `scale(${kk})`;
      this.cara.style.transform = `translate(${ox.x}px,${oy.x}px) scale(${kk * s.x})`;
      this.pil.style.transform = `translateY(${borde + 5}px)`;
      this.pie.style.transform = `translateY(${this.estado === 'bandeja' ? 47 : borde + 23}px)`;
    }
  }
  const bota = (el, a, delay = 0) => el.animate(poco.matches ? [{ opacity: .5 }, { opacity: 1 }] : [{ scale: 1 }, { scale: a, offset: .4 }, { scale: 1 }], { duration: 360, delay, easing: 'ease-out' });
  const sentadas = () => [...fichas.values()].filter((f) => !f.yendose && f.q.s).sort((a, b) => lado.get(a.clave) - lado.get(b.clave));
  function ficha(q) {
    let f = fichas.get(q.clave);
    if (!f) fichas.set(q.clave, f = new Ficha(q));
    else if (f.yendose) { f.yendose = false; f.el.inert = false; f.tirada = null; f.vuelve = true; f.el.classList.remove('se-va', 'mismo'); }
    return f;
  }

  /* ---------- El panel crece y encoge recortando, sin empujar nada ----------
     La cabecera no se mueve de debajo del ratón: lo que crece cuelga hacia abajo. Si no cabe en la ventana, sube lo justo. */
  const REPOSO = 290, alto = new Muelle(REPOSO, .3), sube = new Muelle(0, .3); let caja = REPOSO, arriba = 8;
  const mide = (h) => { caja = h; panel.style.height = h + 'px'; };
  const loQueSube = (h) => Math.max(0, Math.min(arriba - 8, arriba + h + 12 - innerHeight));
  function ponAlto(h) { if (h === alto.fin) return; mide(Math.max(alto.x, h)); alto.a(h, { resp: .4 }); sube.a(loQueSube(h), { resp: .4 }); }
  function dibuja() {
    for (const f of fichas.values()) f.dibuja();
    dibujaOpciones();
    const falta = caja - alto.x, corta = falta > .4;
    tapa.style.clipPath = corta ? `inset(0 0 ${falta}px 0 round 12px)` : ''; sombra.style.transform = corta ? `scaleY(${alto.x / caja})` : '';
    cuerpo.style.transform = sube.x ? `translateY(${-sube.x}px)` : '';
  }
  function posado() {
    if (caja !== alto.fin) { mide(alto.fin); tapa.style.clipPath = sombra.style.transform = ''; }
    if (ui.historial) releva();
  }

  /* ---------- Lo suyo de una cara: sale de detrás de ella ---------- */
  const asoma = new Muelle(0, .002), lente = new Muelle(0, .1); let col = { filas: [] };
  const MODOS = [['viendo', 'eye', 'Viéndolo'], ['fondo', 'moon', 'De fondo']];
  function ponOpciones(q, sit, sitio) {
    opciones.inert = !q; if (!q) return asoma.a(0, { resp: .2 });
    const { s, tab } = q, doble = sit === 'repetido' && mismoCanal(tab, activeTab()), L = [];
    if (sit === 'lleno') L.push(['cambiar', 'arrow-left-right', 'Cambiar', () => activateAutoLoot(activeTab(), 'viendo', tab)]);
    if (doble) L.push(['traer', 'log-in', 'Traer aquí', () => activateAutoLoot(activeTab(), s.modo)]);
    if (!s.vista) L.push(['ir', 'arrow-right', doble ? 'Ir a la otra' : 'Ir al canal', () => activateTab(tab.id)]);
    const primera = s.vista ? '' : L[0][0]; L.push(['apagar', 'power', 'Apagar', () => setAutoLoot(tab, false)]);
    const clave = tab.id + ' ' + s.vista + L.map((o) => o[0]);
    if (col.clave !== clave || !asoma.fin) {
      const lados = document.createElement('div'), nota = document.createElement('div'); lados.className = 'ac-lado'; nota.className = 'ac-nota';
      if (s.vista) lados.append(ponModos(q));   // el modo solo se cambia en el canal que tienes delante: en otro, sonaría encima de lo que ves
      for (const [k, i, t, haz] of L) { const b = document.createElement('button'); b.className = 'ac-op' + (k === primera ? ' accion' : ''); b.dataset.op = k; b.innerHTML = icono(i) + t; b.onclick = haz; lados.append(b); }
      opciones.replaceChildren(lados, nota);
      if (asoma.fin) funde(lados); else if (s.vista) lente.pon(s.modo === 'fondo' ? 42 : 0);
      col = { clave, filas: [...lados.children, nota], lados, nota, lente: $('.ac-lente', lados), h: s.vista ? 128 : L.length * 44 - 4 };
      if (ui.teclado) setTimeout(() => $('[aria-checked=true], .ac-op', lados)?.focus());
    }
    const izq = sitio.x < 160, dura = duracion(tab);
    col.dir = izq ? 1 : -1; col.x = izq ? 160 : 16; col.y = sitio.y - col.h / 2;
    col.nota.style.top = sitio.y + 89 - col.y + 'px';
    col.nota.innerHTML = (dura ? 'Desde hace ' + dura : 'Recién encendido') + '<br>' + (s.modo !== 'fondo' ? 'con tu sonido y calidad' : tab.muted ? 'sin sonido, calidad baja' : 'con sonido, calidad baja');
    for (const b of $$('[role=radio]', col.lados)) { const si = b.dataset.op === s.modo; b.setAttribute('aria-checked', si); b.tabIndex = si ? 0 : -1; }
    lente.a(s.modo === 'fondo' ? 42 : 0, { resp: .3, amor: .82 });
    opciones.classList.add('si'); opciones.setAttribute('aria-label', q.nombre); asoma.a(1, { resp: .34 });
  }
  function ponModos({ tab }) {
    const d = document.createElement('div'), bot = (o, tag, mas = '') => `<${tag} class="ac-op" ${mas}>${icono(o[1])}${o[2]}</${tag}>`;
    d.className = 'ac-modo'; d.setAttribute('role', 'radiogroup'); d.setAttribute('aria-label', 'Cómo lo tienes puesto');
    // La lente lleva dentro una copia de las palabras en el color contrario: al deslizarse, cada letra cambia justo donde la toca
    d.innerHTML = MODOS.map((o) => bot(o, 'button', `role="radio" data-op="${o[0]}"`)).join('') + `<div class="ac-lente" aria-hidden="true"><div>${MODOS.map((o) => bot(o, 'div')).join('')}</div></div>`;
    for (const b of $$('button', d)) b.onclick = () => { if (tabALaVista(tab) && !!tab.lowRes !== (b.dataset.op === 'fondo')) enModoClaim(tab, b.dataset.op); };
    d.onkeydown = (e) => { if (/^Arrow/.test(e.key)) { e.preventDefault(); const b = $$('button', d).find((x) => x !== document.activeElement); b.focus(); b.click(); } };
    return d;
  }
  function dibujaOpciones() {
    const p = asoma.x; if (p <= .003 && !asoma.fin) return opciones.classList.remove('si');
    opciones.style.transform = `translate(${col.x}px,${col.y}px)`;
    col.filas.forEach((f, i) => {
      const tarda = i * .07 + (f === col.nota ? .3 : 0), q = Math.max(0, Math.min(1, (p - tarda) / (1 - tarda)));   // la nota, la última: cuando el nombre ya ha pasado
      f.style.opacity = Math.max(0, Math.min(1, (q - .34) / .5)); f.style.transform = q === 1 ? '' : `translateX(${(q - 1) * 44 * col.dir}px) scale(${.9 + .1 * q})`;
    });
    if (col.lente) { col.lente.style.transform = `translateY(${lente.x}px)`; col.lente.firstChild.style.transform = `translateY(${-lente.x}px)`; }
  }

  /* ---------- De lo que hay a lo que se ve ---------- */
  let pendiente = false, visto = new Map(), delante = null;   // visto: clave -> pestaña, lo que reclamaba en el último repaso; delante: la pestaña que tenías
  const abierto = () => !panel.classList.contains('hidden');
  function pide() { if (!pendiente && abierto()) { pendiente = true; queueMicrotask(() => { pendiente = false; if (abierto()) pinta(); }); } }
  // Qué pone en la etiqueta del aro. Blanca: lo que puedes hacer ya. Gris: cómo está puesto. Con color: lo que acaba de caer
  function etiqueta(f, { s, tab }, sit) {
    f.haz = null;
    if (!s) return ['accion', 'power', 'Encender'];
    if (sit === 'lleno') { f.haz = () => activateAutoLoot(activeTab(), 'viendo', tab); return ['accion', 'arrow-left-right', 'Cambiar']; }
    if (sit === 'repetido' && mismoCanal(tab, activeTab())) { f.haz = () => activateAutoLoot(activeTab(), s.modo); return ['accion', 'log-in', 'Traer aquí']; }
    if (f.novedad) return ['nueva', '', f.novedad.t];   // nunca tapa un botón que ibas a pulsar
    if (s.rechazado) { f.haz = () => { tab.claimRechazado = false; recargaWv(tab.webview); pide(); }; return ['accion', 'arrow-path', 'Recargar']; }
    if (s.modo === 'fondo') return ['estado', 'moon', 'De fondo'];
    return s.vista ? ['estado', 'eye', 'Viéndolo'] : tab.muted ? ['estado', 'speaker-x-mark', 'Sin sonido'] : ['estado', 'speaker-wave', 'Sonando'];
  }
  function dice(f, q, sit, media) {   // media: solo tiene la mitad del ancho
    const { s } = q, [c, i, t] = etiqueta(f, q, sit), abierta = ui.abierta === q.clave && !ui.historial;
    muda(f.pildora, c + t, (i ? icono(i) : '') + escapeHtml(t) + (c === 'estado' ? icono('chevron-down', 'punta') : ''), { clase: c, dy: 0 });
    f.pildora.tabIndex = f.haz ? 0 : -1; if (f.haz) { f.pildora.removeAttribute('aria-hidden'); f.pildora.setAttribute('aria-label', `${t} ${q.nombre}`); } else f.pildora.setAttribute('aria-hidden', 'true');
    const nombre = escapeHtml(q.nombre); f.nombre.innerHTML = abierta ? nombre.replace(/_/g, '_<wbr>') : nombre; f.nombre.title = f.nombre.scrollWidth > f.nombre.clientWidth ? q.nombre : '';
    if (!s) {
      const capa = muda(f.lleva, 'aparte' + media, `<button class="ac-aparte" title="Sin sonido y en calidad baja, para hacer otra cosa mientras">${media ? '' : icono('moon')}Dejarlo de fondo</button>`);
      capa.firstChild.onclick = () => activateAutoLoot(f.q.tab, 'fondo'); f.plato.setAttribute('aria-label', 'Encender en ' + q.nombre); f.plato.removeAttribute('aria-expanded'); return;
    }
    if (f.novedad?.nombre) muda(f.lleva, 'drop' + f.novedad.n, `<span class="premio-nuevo">${escapeHtml(f.novedad.nombre)}</span>`);
    else if (!lleva(s)) muda(f.lleva, 'nada' + media, media ? 'Esperando cofres' : 'Esperando el primer cofre');
    else {
      const hay = [['cofre', s.cofres], ['drop', s.drops]].filter((x) => x[1]), ancho = hay.map((x) => x[1]).join('').length > 4 ? ' ancho' : '';
      const capa = muda(f.lleva, 'datos' + hay.map((x) => x[0]) + ancho, `<span class="ac-datos${ancho}">${hay.map(([u]) => `<span class="ac-dato"><b class="ac-muda" data-n="${u}"></b><span data-u="${u}"></span></span>`).join('')}</span>`);
      for (const [u, n] of hay) { muda($(`[data-n=${u}]`, capa), n, miles.format(n), { dy: 13 }); $(`[data-u=${u}]`, capa).textContent = uds(n, u); }
    }
    f.plato.setAttribute('aria-expanded', abierta);
    f.plato.setAttribute('aria-label', `${q.nombre}, ${s.modo === 'fondo' ? 'de fondo' : 'con sonido'}, ${lleva(s) ? botin(s.cofres, s.drops) : 'sin cofres todavía'}${duracion(q.tab) ? ', desde hace ' + duracion(q.tab) : ''}${s.rechazado ? '. Twitch no ha dejado cobrar el último cofre' : ''}`);
  }
  function pinta() {
    const { d, sit, ses } = mira(), sillas = [...ses]; if (sit === 'libre') sillas.push(d);
    cuenta2(ses);
    // Cada canal conserva su lado mientras siga sentado; el que llega ocupa el que haya libre
    for (const c of [...lado.keys()]) if (!sillas.some((q) => q.clave === c)) lado.delete(c);
    if (sillas.length === 1) lado.set(sillas[0].clave, 0);
    for (const q of sillas) if (!lado.has(q.clave)) lado.set(q.clave, [...lado.values()].includes(0) ? 1 : 0);
    // Al cambiar de pestaña manda la que tienes delante: una cara de otra que siguiera abierta taparía la suya
    const t = activeTab(); if (delante !== activeId) { delante = activeId; if (!t || claveDe(t) !== ui.abierta) ui.abierta = null; }
    if (!ses.some((q) => q.clave === ui.abierta)) ui.abierta = null;
    const par = sillas.length === 2, ab = ui.historial ? null : ui.abierta, quedan = new Set([...sillas.map((q) => q.clave), sit === 'lleno' ? d.clave : sillas.length ? null : '']);
    pintaHistorial(); panel.classList.toggle('en-historial', ui.historial); escenario.inert = ui.historial; historial.inert = !ui.historial;
    const enLista = ui.historial ? sitiosLista() : null, seVan = [...fichas.values()].filter((f) => !f.yendose && !quedan.has(f.clave));

    // Lleva una ficha a su sitio p. Si alguien se levanta de ahí mismo, el asiento no parpadea: solo cambia quien lo ocupa
    const pon = (q, estado, p, { media, abierta, aparta } = {}) => {
      const f = ficha(q), era = f.estado, cambia = era !== estado, clase = f.el.classList, r = q.canal && enLista?.get(q.canal);
      const estrena = f.nueva || f.vuelve, llega = era === 'bandeja' && cambia && !enLista, seSienta = cambia && (era === 'espera' || era === 'bandeja') && estado !== 'espera';
      Object.assign(f, { q, estado }); f.el.dataset.estado = estado; f.ponCara();
      f.el.inert = !!aparta; clase.toggle('aparta', enLista ? !r : !!aparta); clase.toggle('media', !!media); clase.toggle('abierta', !!abierta);
      if (r) p = { ...r, k: MINI }; else if (mano?.f === f && mano.sitio) p = mano.sitio;
      if (!enLista) { f.relevada = false; clase.remove('relevada'); }
      const antesAhi = (estrena || llega) && !enLista && seVan.find((o) => Math.hypot(o.x.fin - p.x, o.y.fin - p.y) < 3);
      if (antesAhi) { clase.add('mismo'); antesAhi.el.classList.add('mismo'); setTimeout(() => clase.remove('mismo'), 420); }
      if (f.nueva) { f.x.pon(p.x); f.y.pon(p.y + (estado === 'bandeja' ? 26 : 0)); f.k.pon(p.k); f.s.pon(f.tam * .74); f.dibuja(); if (!seco) f.el.offsetWidth; }
      if (estrena) { f.nueva = f.vuelve = false; clase.remove('nueva'); }
      if (llega) f.salta(p);
      const viaje = { resp: .42, amor: enLista ? .92 : .86 }; f.x.a(p.x, viaje); f.y.a(p.y, viaje); f.k.a(p.k, viaje);
      if (mano?.f !== f || !mano.movida) {
        const v = f.tirada || {}; f.tirada = null;
        f.ox.a(0, { resp: .42, amor: .74, v: v.x }); f.oy.a(0, { resp: .42, amor: .74, v: v.y });
        f.s.a(r ? 1 : f.tam, seSienta ? { resp: .46, amor: .56 } : { resp: .36, amor: .8 });
        if (seSienta) { f.late('', 330); if (era === 'espera') f.oy.empuja(f.oy.v - 260, { resp: .4, amor: .6 }); }
      }
      if (cambia && poco.matches && !seco) f.el.animate([{ opacity: .25 }, { opacity: 1 }], { duration: 200 });
      return f;
    };
    let lasuya = null;
    for (const q of sillas) {
      const der = lado.get(q.clave) === 1, abierta = ab === q.clave;
      const p = !par && !ab ? { x: 160, y: 126, k: 1 } : { x: der ? 240 : 80, y: par ? 116 : 122, k: PAR };
      if (ab && !abierta) p.x += der ? 22 : -22;   // la otra se aparta y le deja su sitio
      dice(pon(q, q.s ? q.s.modo : 'espera', p, { media: par || !!ab, abierta, aparta: ab && !abierta }), q, sit, par || !!ab);
      if (abierta) lasuya = [q, sit, p];
    }
    if (sit === 'lleno') {
      const f = pon(d, 'bandeja', { x: 160, y: 306, k: 1 });
      f.nombre.textContent = d.nombre; muda(f.lleva, 'cual', 'Solo caben dos. ¿Cuál cambias?', { estilo: 'line-height:20px' }); f.plato.setAttribute('aria-label', d.nombre + ' quiere entrar. Elige cuál cambias');
    }
    if (!sillas.length) {
      const f = pon({ clave: '', canal: '', nombre: '', s: null }, 'vacio', { x: 160, y: 126, k: 1 }), enTwitch = activeIsTwitch();
      f.lema.innerHTML = LEMA.vacio; f.el.classList.toggle('sin-pil', enTwitch); f.pil.classList.toggle('larga', !enTwitch); f.pil.style.display = enTwitch ? 'none' : '';
      f.haz = enTwitch ? null : () => { const t = tabsVisibles().find((x) => x.kind === 'web' && /(^|\.)twitch\.tv$/.test(hostOf(x.url))); if (t) activateTab(t.id); else createTab('https://www.twitch.tv/'); };
      muda(f.pildora, 'abrir', icono('external-link') + 'Abrir Twitch', { clase: 'accion', dy: 0 }); f.pildora.tabIndex = 0;
      f.nombre.textContent = 'Su cara saldrá aquí'; muda(f.lleva, 'vacio', 'y la enciendes con un toque', { estilo: 'font-size:13px;line-height:15px' });
      f.plato.setAttribute('aria-label', 'Entra en un canal de Twitch: su cara saldrá aquí y la enciendes con un toque'); f.plato.tabIndex = -1;
    }
    seVan.forEach((f) => f.vete());
    ponOpciones(...(lasuya || []));
    pintaFrase(sit, par, ab, ses); pintaTotal(); pideCaras();
    if (poco.matches || seco) { dibuja(); posado(); }
  }
  // Una sola frase, y solo cuando hay algo que decir. De paso, lo que mide el panel
  function pintaFrase(sit, par, ab, ses) {
    const malo = ses.find((q) => q.s.rechazado), y = ab ? (par ? 262 : 268) : par ? 259 : 278; let t = '', h = REPOSO;
    if (sit === 'lleno') h = 404;
    else if (malo && (!ab || ab === malo.clave)) { t = `Twitch no ha dejado cobrar el último cofre.<br>Recarga ${malo.s.vista ? 'la' : 'su'} pestaña o cóbralo a mano.`; h = y + 52; }
    else if (ab) h = REPOSO;
    else if (sit === 'repetido') { t = 'Lo tienes encendido en otra pestaña'; h = y + 34; }
    else if (ses.length === 2) t = 'Puntos en los dos, drops en uno a la vez';
    else if (par) t = 'Caben los dos a la vez';
    else if (sit === 'fuera' && ses.length) { t = 'Cabe otro canal. Entra en él y saldrá aquí.'; h = y + 34; }
    muda(frase, t + y, t, { estilo: `top:${y}px`, dy: 4 }); ponAlto(ui.historial ? altoLista() : Math.max(REPOSO, h));
  }
  function pintaTotal() {
    const { cofres, drops } = totales(), hay = loot.length, suma = hay ? botin(cofres, drops) : 'Todo por ganar', tx = $('.ac-tx', total), punta = $('i', total), x = punta.offsetLeft;
    muda(tx, ui.historial ? 'Historial' : suma, ui.historial ? 'Historial' : suma, { dy: 5 });
    for (const v of tx.children) if (v.dataset.sale) v.style.position = 'absolute';   // la que se va ya no ocupa
    if (x !== punta.offsetLeft && !seco && !poco.matches) punta.animate([{ transform: `translateX(${x - punta.offsetLeft}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.23,1,.32,1)' });
    total.title = ui.historial ? '' : 'Historial'; total.setAttribute('aria-expanded', ui.historial); total.setAttribute('aria-label', 'Historial: ' + (hay ? suma : 'aún nada'));
  }
  // Lo que ha cambiado desde el último repaso, dicho para quien usa lector de pantalla. Si un canal ha pasado de otra pestaña a esta, salta
  function cuenta2(ses) {
    const ahora = new Map(ses.map((q) => [q.clave, q]));
    if (!seco) {
      for (const [c, q] of ahora) { const v = visto.get(c); if (!v) dilo(q.nombre + ' encendido'); else if (v.tab !== q.tab) { const f = fichas.get(c); f?.late(); f?.oy.empuja(-240, { resp: .4, amor: .55 }); } }
      for (const [c, q] of visto) if (!ahora.has(c)) { dilo(q.nombre + ' apagado'); if (ui.teclado) setTimeout(() => { const f = fichas.get(c); (f && !f.yendose ? f.plato : sentadas()[0]?.plato || total).focus(); }); }   // el foco no se pierde
    }
    visto = ahora;
  }
  const dilo = (t) => { voz.textContent = t; };

  /* ---------- Historial: las mismas caras, vistas de más lejos ---------- */
  let firma = null;
  function pintaHistorial() {
    const { cofres, drops } = totales();
    for (const [k, n, u] of [['cofres', cofres, 'cofre'], ['drops', drops, 'drop']]) { muda($(`[data-n=${k}]`, historial), n, miles.format(n), { dy: 20 }); $(`[data-u=${k}]`, historial).textContent = uds(n, u); }
    $('.ac-totales').classList.toggle('ancho', String(cofres).length + String(drops).length > 5);
    const clave = [loot.length, loot[0]?.t, loot[0]?.channel, loot[0]?.kind, !!ui.borrado, new Date().toDateString()].join(); if (clave === firma) return;
    firma = clave;
    const fila = (c, i) => { const nombre = c.canal ? caras[c.canal]?.n || c.canal : 'Con dos canales a la vez'; return `<article class="ac-fila" style="--i:${i}" data-canal="${escapeHtml(c.canal)}">
      <div class="ac-mini${ui.historial && [...fichas.values()].some((f) => f.q.canal === c.canal && f.relevada === false) ? ' espera' : ''}">${c.canal ? cara(c.canal, nombre, 70) : icono('gift')}</div>
      <div class="ac-quien"><div class="ac-nombre">${escapeHtml(nombre)}</div>${c.cofres ? cuenta(c.cofres, 'cofre') : cuenta(c.drops.length, 'drop')}</div>
      <div class="ac-saldo">${c.saldo != null ? `<b>${miles.format(c.saldo)}</b>puntos` : ''}</div>
      ${c.drops.slice(0, 40).map((x) => `<div class="ac-premio"><span title="${escapeHtml(x.name || '')}">${escapeHtml(x.name || 'Drop reclamado')}</span><time>${cuando(x.t)}</time></div>`).join('')}</article>`; };
    const vuelve = `<button class="ac-deshacer" data-op="deshacer">${icono('undo-2')}Deshacer</button>`;
    lista.innerHTML = loot.length ? porCanal().map(fila).join('') + `<div class="ac-fin">${ui.borrado ? vuelve : '<button class="ac-vaciar" data-op="vaciar">Vaciar historial</button>'}</div>`
      : `<div class="ac-nada">${ui.borrado ? 'Historial vacío' + vuelve : 'La vitrina está vacía.<br>De momento.'}</div>`;
    sigueLista();
  }
  const altoLista = () => Math.min(520, innerHeight - 20, 116 + lista.scrollHeight);
  const sigueLista = () => lista.classList.toggle('sigue', lista.scrollHeight - lista.clientHeight - lista.scrollTop > 6);
  // Dónde cae la foto de cada canal dentro del panel (solo las que se ven)
  function sitiosLista() {
    const r = new Map();
    for (const a of $$('.ac-fila', lista)) { const el = $('.ac-mini', a), y = lista.offsetTop + a.offsetTop + el.offsetTop - lista.scrollTop + 20; if (a.dataset.canal && y > 116 && y < 510) r.set(a.dataset.canal, { x: 36, y, el }); }
    return r;
  }
  // Al llegar, la foto de la fila toma el relevo de la ficha, y ya se puede desplazar la lista
  function releva() {
    for (const f of fichas.values()) if (!f.relevada && !f.yendose) { f.relevada = true; f.el.classList.add('relevada'); }
    for (const c of $$('.ac-mini.espera', lista)) c.classList.remove('espera');
  }
  function abreHistorial(si) {
    if (si === ui.historial) return;
    if (si) lista.scrollTop = 0;
    const sitios = sitiosLista(), vuela = !poco.matches && !seco; ui.historial = si; firma = null;
    if (si) { ui.abierta = null; for (const f of fichas.values()) f.relevada = false; pintaHistorial(); if (!vuela) releva(); }
    else for (const f of fichas.values()) { const r = f.q.canal && sitios.get(f.q.canal); if (r && f.relevada) { f.x.pon(r.x); f.y.pon(r.y); f.k.pon(MINI); f.s.pon(1); if (vuela) r.el.classList.add('espera'); } }
    pinta();
  }
  lista.addEventListener('scroll', () => { if (ui.historial && lista.scrollTop > 0 && vivos.size) releva(); sigueLista(); }, { passive: true });
  lista.addEventListener('click', (e) => {
    const o = e.target.closest('[data-op]')?.dataset.op; if (!o) return;
    if (o === 'vaciar') { ui.borrado = loot; ponLoot([]); } else { const l = ui.borrado; ui.borrado = null; ponLoot([...loot, ...l]); }
    if (!e.detail) setTimeout(() => $('[data-op]', lista)?.focus({ preventScroll: true }));
  });

  /* ---------- Agarrar una cara ---------- */
  let mano = null;
  const donde = (e, r) => ({ x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp });
  const blando = (v, a, b) => { const g = (d) => d * 33 / (60 + .55 * d); return v < a ? a - g(a - v) : v > b ? b + g(v - b) : v; };   // en el borde del panel cede, no choca
  const lejos = (f, x, y) => Math.hypot(x - f.x.fin, y - f.y.fin);
  const ocupante = (x, y, r, menos) => sentadas().filter((o) => o !== menos && lejos(o, x, y) < r).sort((a, b) => lejos(a, x, y) - lejos(b, x, y))[0];
  function agarra(f, e) {
    if (mano || e.button || ui.historial || f.yendose) return;   // un solo dedo a la vez
    const r = cuerpo.getBoundingClientRect(), p = donde(e, r);
    mano = { f, id: e.pointerId, r, p0: p, p, gx: p.x - f.x.x - f.ox.x, gy: p.y - f.y.x - f.oy.x, tam: f.k.x * f.s.x, movida: false, rastro: [p], margen: e.pointerType === 'mouse' ? 4 : 9 };
    try { f.el.setPointerCapture(e.pointerId); } catch { /* el dedo ya no está */ }
    if (f.estado === 'vacio') return;
    f.el.classList.add('apretada'); f.ap.a(.962, { resp: .16 }); if (f.estado === 'espera') f.s.a(TAM.espera - .03, { resp: .16 });
  }
  function arrastra(e) {
    if (!mano || e.pointerId !== mano.id || mano.f.estado === 'vacio') return;
    const { f, p0, rastro } = mano, p = mano.p = donde(e, mano.r); rastro.push(p); while (rastro.length > 2 && p.t - rastro[0].t > 90) rastro.shift();
    if (!mano.movida && Math.hypot(p.x - p0.x, p.y - p0.y) > mano.margen) {
      mano.movida = true; f.el.classList.add('en-mano'); f.el.classList.remove('apretada'); f.ap.a(1, { resp: .25 });
      if (ui.abierta) { mano.sitio = { x: f.x.fin, y: f.y.fin, k: f.k.fin }; ui.abierta = null; pinta(); }   // el hueco se queda donde la cogiste
      f.s.a(f.q.s ? EN_MANO : EN_MANO_CHICA, { resp: .28, amor: .85 });
    }
    pideCuadro();
  }
  // Pegada al dedo por donde se agarró, también mientras cambia de tamaño
  function sigue() {
    const { f, p, gx, gy, tam, movida } = mano; if (f.estado === 'vacio') return;
    const r = Math.hypot(gx, gy) > 64 * tam ? 1 : f.k.x * f.s.x / tam, x = blando(p.x - gx * r, 34, 286), y = blando(p.y - gy * r, 34, alto.fin - 34);
    f.ox.pon(x - f.x.x); f.oy.pon(y - f.y.x); if (movida) valora(x, y);
  }
  // Mientras la llevas, el panel te va diciendo qué pasará si la sueltas ahí
  function valora(x, y) {
    const f = mano.f, d = lejos(f, x, y), bandeja = f.estado === 'bandeja', otra = ocupante(x, y, bandeja ? 74 : 62, f);
    if (bandeja) {
      if (otra === mano.otra) return;
      mano.otra?.s.a(mano.otra.tam, { resp: .34, amor: .8 }); otra?.s.a(.42, { resp: .3, amor: .85 }); mano.otra = otra;   // el de debajo encoge y cede el sitio
      f.s.a(otra ? .78 : EN_MANO_CHICA, { resp: .3, amor: .8 }); return;
    }
    const fuera = d > 56 && !otra; if (fuera !== !!mano.fuera) { mano.fuera = fuera; if (fuera) f.lema.innerHTML = f.q.s ? LEMA.apaga : LEMA.enciende; f.el.classList.toggle('fuera', fuera); }
    if (f.q.s) f.luz.style.opacity = Math.max(.12, 1 - d / 60) * (f.estado === 'fondo' ? .6 : 1);
  }
  function suelta(e, cancela) {
    if (!mano || e.pointerId !== mano.id) return;
    const { f, movida, rastro, otra, fuera } = mano, a = rastro[0], b = rastro.at(-1), dt = (b.t - a.t) / 1000, viva = dt > .004 && e.timeStamp - b.t < 70; mano = null;
    f.el.classList.remove('apretada', 'en-mano', 'fuera'); f.ap.a(1, { resp: .3, amor: .7 }); otra?.s.a(otra.tam, { resp: .34, amor: .8 });
    f.luz.style.opacity = fuera && f.q.s ? 0 : ''; setTimeout(() => { if (mano?.f !== f) f.luz.style.opacity = ''; }, 320);   // ya estaba apagado: que no destelle
    if (!movida) { if (!cancela) f.toca(false); return pinta(); }
    // A dónde iba, no dónde estaba: con un tirón basta
    const v = f.tirada = viva ? { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt } : { x: 0, y: 0 }, x = f.x.x + f.ox.x + v.x * .066, y = f.y.x + f.oy.x + v.y * .066, d = lejos(f, x, y);
    ui.teclado = false;
    if (!cancela) {
      if (f.estado === 'bandeja') { const o = ocupante(x, y, 80, f); if (o) activateAutoLoot(f.q.tab, 'viendo', o.q.tab); }
      else if (f.estado === 'espera') { if (d < 60 || ocupante(x, y, 62, f)) activateAutoLoot(f.q.tab, 'viendo'); }
      else {
        const o = [...fichas.values()].find((o) => o !== f && !o.yendose && lado.has(o.clave) && lejos(o, x, y) < 62);
        if (o) { const l = lado.get(f.clave); lado.set(f.clave, lado.get(o.clave)); lado.set(o.clave, l); }   // una sobre otra: se cambian el sitio
        else if (d > 56) setAutoLoot(f.q.tab, false);
      }
    }
    pinta();
  }
  // Dos toques seguidísimos en el mismo punto son el mismo toque: el segundo no pulsa lo que acaba de salir debajo
  let toque = { t: -1e9 }, repe = false;
  panel.addEventListener('pointerdown', (e) => { const p = { t: e.timeStamp, x: e.clientX, y: e.clientY }; repe = p.t - toque.t < 260 && Math.hypot(p.x - toque.x, p.y - toque.y) < 8; toque = p; if (repe) e.stopPropagation(); }, true);
  panel.addEventListener('click', (e) => { if (repe && e.detail) { e.stopPropagation(); e.preventDefault(); } else ui.teclado = !e.detail; }, true);
  escenario.addEventListener('click', (e) => { if (e.target === escenario && ui.abierta) { ui.abierta = null; pinta(); } });

  total.onclick = () => abreHistorial(!ui.historial);
  $('.ac-cerrar').onclick = () => toggleLootPanel(false);
  panel.addEventListener('keydown', (e) => {
    const f = [...fichas.values()].find((x) => x.el.contains(document.activeElement)); if (!f) return;
    if (/^Arrow(Left|Right)$/.test(e.key) && !ui.abierta) { const o = [...fichas.values()].find((x) => x !== f && !x.yendose && lado.has(x.clave)); if (o) { e.preventDefault(); o.plato.focus(); } }
    if (e.key === 'Delete' && f.q.s) { e.preventDefault(); ui.teclado = true; setAutoLoot(f.q.tab, false); }
  });

  let reloj = null;
  const deCero = () => { Object.assign(ui, { abierta: null, historial: false, borrado: null }); mano = null; };
  return {
    pide, ponCaras,
    abre(teclado) {
      deCero(); ui.teclado = teclado; seco = true; panel.classList.add('seco'); firma = null; pinta(); $('.ac-lista').scrollTop = 0;
      // Pegado a su botón; en reposo, sin salirse por abajo
      const r = els.sbLoot.getBoundingClientRect(); arriba = Math.max(8, Math.min(Math.round(r.top - 8), innerHeight - REPOSO - 12));
      panel.style.top = arriba + 'px'; panel.style.left = Math.round(r.right + 12) + 'px'; sube.pon(loQueSube(alto.fin)); dibuja(); posado();
      requestAnimationFrame(() => requestAnimationFrame(() => { seco = false; panel.classList.remove('seco'); }));
      if (teclado) setTimeout(() => ($('.ac-ficha:not([inert]) .ac-plato:not([tabindex="-1"]), .ac-pildora') || total).focus());
      clearInterval(reloj); reloj = setInterval(() => { if (abierto()) pide(); else { clearInterval(reloj); reloj = null; } }, 10000);   // lo que lleva encendido cada uno
    },
    cierra() { clearInterval(reloj); reloj = null; deCero(); for (const f of fichas.values()) { clearTimeout(f.reloj); f.novedad = null; } },
    // Escape, de dentro hacia fuera: primero lo que haya abierto dentro. false: no había nada, se cierra el panel
    atras() {
      if (!abierto()) return false;
      ui.teclado = true;
      if (mano?.movida) { suelta({ pointerId: mano.id, timeStamp: 0 }, true); return true; }
      if (ui.historial) { abreHistorial(false); total.focus(); return true; }
      if (ui.abierta) { const f = fichas.get(ui.abierta); ui.abierta = null; pinta(); f?.plato.focus(); return true; }
      return false;
    },
    // Acaba de cobrar algo en esa pestaña
    celebra(tab, tipo, nombre) {
      if (!abierto()) return;
      fichas.get(claveDe(tab))?.celebra(tipo, nombre); dilo(tipo === 'drop' ? 'Drop: ' + (nombre || 'reclamado') : 'Cofre cobrado en ' + canalClaim(tab)); pide();
    }
  };
})();
