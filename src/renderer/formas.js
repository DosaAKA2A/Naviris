/* Formas de los widgets y del dock: cada uno se dibuja con piezas de cristal recortadas sobre la rejilla y
   guarda la suya (w.forma; el dock, naviris.dockEstilo). Se elige con el botón de la paleta al editar. */
(() => {
  const I = window.icon;

  /* ===== formas ===== */
  const C = 150, W = 312;   // celda y dos celdas con su hueco (hub-escala.js)
  const forma = (p) => { let d = ''; const n = p.length; p.forEach((b, i) => { const a = p[(i + n - 1) % n], c = p[(i + 1) % n], la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), k = Math.min(b[2], la / 2, lc / 2), u = [b[0] + (a[0] - b[0]) / la * k, b[1] + (a[1] - b[1]) / la * k], v = [b[0] + (c[0] - b[0]) / lc * k, b[1] + (c[1] - b[1]) / lc * k], t = (m, j) => (m[j] + (b[j] - m[j]) * .55).toFixed(2); d += `${i ? 'L' : 'M'}${u[0].toFixed(2)} ${u[1].toFixed(2)}C${t(u, 0)} ${t(u, 1)} ${t(v, 0)} ${t(v, 1)} ${v[0].toFixed(2)} ${v[1].toFixed(2)}`; }); return d + 'Z'; };
  /* máscara y no clip-path: con la rejilla ampliada, clip-path deja el desenfoque sin recortar */
  const pieza = (cl, w, d, dentro = '', x = 0, y = 0, h = C) => `<div class="cu ${cl}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;--mk:url('data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><path d="${d}"/></svg>`)}')">${dentro}<svg class="canto" width="${w}" height="${h}"><path d="${d}"/></svg></div>`;
  const redondo = 'M75 0A75 75 0 1 1 74.9 0Z', mordido = 'M85.49 149.26A75 75 0 1 1 149.26 85.49A9 9 0 0 1 136.93 92.55A34 34 0 0 0 92.55 136.93A9 9 0 0 1 85.49 149.26Z';
  const abraza = `M147 0L${W - 24} 0A24 24 0 0 1 ${W} 24L${W} 126A24 24 0 0 1 ${W - 24} 150L147 150A10 10 0 0 1 139.6 133.3A87 87 0 0 0 139.6 16.7A10 10 0 0 1 147 0Z`;

  const caja4 = (w, h, r = 24) => forma([[0, 0, r], [w, 0, r], [w, h, r], [0, h, r]]);
  /* ===== cuenta: Círculo o Diagonal, en 2x1, 1x1 y 2x2 ===== */
  const ir = (x, y, s) => `<span class="ir" style="left:${x}px;top:${y}px;width:${s}px;height:${s}px">${I('arrow-up-right')}</span>`;
  const CTA = {
    circulo: (tx) => pieza('ft', C, redondo) + pieza('', W, abraza, `<div class="tx rot" style="left:176px;top:28px">Cuenta</div><div class="tx cta" style="left:176px;bottom:19px;width:118px">${tx}</div>`) + ir(W - 58, 18, 40),   // rótulo y flecha arriba, nombre y fecha abajo: mismo margen por los cuatro lados (Dosa, 2026-12-24)
    circulo1: () => pieza('ft', C, mordido) + ir(C - 52, C - 52, 52),
    diagonal: (tx) => pieza('ft', 190, forma([[0, 0, 24], [184, 0, 16], [120, C, 16], [0, C, 24]])) + pieza('', W, forma([[197, 0, 16], [W, 0, 24], [W, C, 24], [133, C, 16]]), `<div class="tx de-r" style="left:163px;bottom:18px;width:130px">${tx}</div>`) + ir(W - 56, 12, 44),
    diagonal1: () => pieza('ft', C, forma([[0, 0, 24], [C, 0, 24], [C, 48, 14], [48, C, 14], [0, C, 24]])) + pieza('ac', C, forma([[C, 65, 14], [C, C, 24], [65, C, 14]]), `<span class="ic">${I('arrow-up-right')}</span>`),
    circulo2: (tx) => pieza('ft', 218, 'M109 0A109 109 0 1 1 108.9 0Z', '', 0, 0, 218) + ir(230, 0, 82) + pieza('', 82, caja4(82, 124, 41), '', 230, 94, 124) + `<button class="b-tema" title="Claro u oscuro" style="left:230px;top:94px;width:82px;height:124px">${I('moon')}</button>` + pieza('', W, caja4(W, 82), `<div class="tx" style="left:20px;top:17px;width:272px">${tx}</div>`, 0, 230, 82),
    diagonal2: (tx) => pieza('ft', W, forma([[0, 0, 24], [W, 0, 24], [W, 150, 16], [0, 214, 16]]), '', 0, 0, 214) + pieza('', W, forma([[0, 66, 16], [W, 2, 16], [W, 150, 24], [0, 150, 24]]), `<div class="tx de-r" style="right:20px;bottom:20px;width:200px">${tx}</div>`, 0, 162) + ir(16, 252, 44)
  };
  const suf = (b) => (b.classList.contains('t-1x1') ? '1' : b.classList.contains('t-2x2') ? '2' : b.classList.contains('t-1x2') ? 'v' : '');   // plantilla según la talla
  const editando = () => els.hub.classList.contains('editing');
  /* cada widget recuerda la suya (w.forma); la primera de la lista es la de partida */
  const suya = (b, lista) => { const w = widgets.find((x) => x.id === b.closest('.widget')?.dataset.id); return w && lista.includes(w.forma) ? w.forma : lista[0]; };
  window.renderUserCard = function (body) {
    const on = !!(account && account.token), n = on ? nombreCuenta() : 'Tu cuenta', st = on && store.get('naviris.syncStamp', 0), f = on && fotoLocal(), hoy = st && new Date(st).toDateString() === new Date().toDateString();
    body.classList.add('ho');
    body.innerHTML = CTA[suya(body, ['circulo', 'diagonal']) + suf(body)](`<p class="no${n.length > 9 ? ' muy' : n.length > 6 ? ' lar' : ''}">${escapeHtml(n)}</p><p class="de">${!on ? 'Iniciar sesión' : st ? 'Al día · ' + (hoy ? 'hoy' : new Date(st).toLocaleDateString('es', { day: 'numeric', month: 'short' })) : 'Sin sincronizar'}</p>`);
    // La foto llega del servidor: va por style, nunca dentro del HTML
    const ft = body.querySelector('.ft'); if (f) ft.style.backgroundImage = `url("${f}")`; else ft.insertAdjacentHTML('afterbegin', on ? `<b class="ini">${escapeHtml((n[0] || '·').toUpperCase())}</b>` : `<b class="ini sin">${I('user-circle')}</b>`);
    body.title = on ? account.email : 'Tema, fondo y ajustes en la nube, en cualquier equipo'; body.onclick = (e) => { if (editando()) return; if (e.target.closest('.b-tema')) document.getElementById('hub-theme').click(); else showAccountModal(); };
  };
  /* ===== monitor: Líquido o Marcas, en 2x1 y 1x1. Los datos son los de siempre (sysStats cada 3 s con el hub a la vista) ===== */
  const dato = (k) => `<span>${k.toUpperCase()}</span><b class="v"><i class="v-${k}">–</i><small>%</small></b>`;
  const boton = (cl, x, y, s) => `<button class="bt ${cl === 'libera' ? 'ac' : 'gl'} b-${cl}" title="${cl === 'libera' ? 'Liberar: duerme las pestañas de fondo que no suenan' : 'Modo juego: duerme las pestañas de fondo y las silencia'}" style="left:${x}px;top:${y}px;width:${s}px;height:${s}px">${I(cl === 'libera' ? 'arrow-path' : 'play')}</button>`;
  const olas = `<svg class="lq" width="${C}" height="${C}"><g><path d="M0 5C25 -9 50 -9 75 3S125 15 150 2V170H0Z" opacity=".22"/><path d="M0 10C25 22 50 20 75 9S125 -1 150 11V170H0Z" opacity=".26"/></g></svg>`;
  // El pulso, de borde a borde y con el color por debajo, como el agua de la RAM: el tercio de abajo estaba vacío (Dosa, 2026-12-24).
  const latido = 'M0 104H40L48 96L56 110L66 82L77 122L86 98L92 104H150', pulso = `<svg class="pl" width="${C}" height="${C}"><g><path class="re" d="${latido}V240H0Z"/><path d="${latido}" vector-effect="non-scaling-stroke"/></g></svg>`;
  const cor = 'M34.5 0A34.5 34.5 0 1 1 34.4 0Z', mini = (k, x) => pieza('', 69, cor, `<svg class="ar" width="69" height="69"><path d="M34.5 4A30.5 30.5 0 1 1 34.4 4Z" class="b"/><path class="ar-${k}" d="M34.5 4A30.5 30.5 0 1 1 34.4 4Z" pathLength="100" stroke-dasharray="0 100"/></svg><div class="ce q">${dato(k)}</div>`, x, 0, 69);
  const corte = (y) => 249 - y * .427, marcas = (k, x, n, paso) => `<svg class="mk mk-${k}" width="${W}" height="69">${Array.from({ length: n }, (_, i) => `<path d="M${x + i * paso + 7.5} 17.5L${x + i * paso - 7} 51.5"/>`).join('')}</svg>`;
  const tira = (k, y, n, b) => pieza('', W, forma([[0, 0, 22], [corte(y) - 7, 0, 11], [corte(y + 69) - 7, 69, 11], [0, 69, 22]]), `<div class="tx t" style="left:18px;top:11px">${dato(k)}</div>` + marcas(k, 100, n, 9.2), 0, y, 69)
    + pieza('pb ' + (b === 'libera' ? 'ac' : ''), W, forma([[corte(y) + 7, 0, 11], [W, 0, 22], [W, 69, 22], [corte(y + 69) + 7, 69, 11]]), '', 0, y, 69) + `<button class="b-${b} bt sin" title="${b === 'libera' ? 'Liberar: duerme las pestañas de fondo que no suenan' : 'Modo juego: duerme las pestañas de fondo y las silencia'}" style="left:${W - 78}px;top:${y}px;width:78px;height:69px;${b === 'libera' ? 'color:var(--accent-fg)' : ''}">${I(b === 'libera' ? 'arrow-path' : 'play')}</button>`;
  const MON = {
    liquido: () => pieza('', C, redondo, olas + `<div class="ce">${dato('ram')}</div>`) + pieza('', C, redondo, pulso + `<div class="ce al">${dato('cpu')}</div>`, C + 12) + boton('juego', 139, 0, 34) + boton('libera', 139, 116, 34),
    liquido1: () => mini('ram', 0) + mini('cpu', 81) + boton('libera', 0, 81, 69) + boton('juego', 81, 81, 69),
    marcas: () => tira('ram', 0, 14, 'libera') + tira('cpu', 81, 10, 'juego'),
    marcas1: () => ['ram', 'cpu'].map((k, i) => pieza('', C, forma([[0, 0, 22], [C, 0, 22], [C, 69, 22], [0, 69, 22]]), `<div class="tx t" style="left:16px;top:11px">${dato(k)}</div>` + marcas(k, 92, 5, 9), 0, i * 81, 69)).join(''),
    liquidov: () => pieza('', C, redondo, olas + `<div class="ce">${dato('ram')}</div>`) + pieza('', C, redondo, pulso + `<div class="ce al">${dato('cpu')}</div>`, 0, 162) + boton('juego', 0, 139, 34) + boton('libera', 116, 139, 34),
    liquido2: () => pieza('', C, redondo, olas + `<div class="ce">${dato('ram')}</div>`) + pieza('', C, redondo, pulso + `<div class="ce al">${dato('cpu')}</div>`, 162) + accion('libera', W, caja4(W, 69, 22), 0, 162, 69, 0, W) + accion('juego', W, caja4(W, 69, 22), 0, 243, 69, 0, W),
    marcasv: () => MON.marcas1() + accion('libera', C, caja4(C, 69, 22), 0, 162, 69, 0, C) + accion('juego', C, caja4(C, 69, 22), 0, 243, 69, 0, C),
    marcas2: () => ['ram', 'cpu'].map((k, i) => pieza('', W, caja4(W, 69, 22), `<div class="tx t" style="left:18px;top:11px">${dato(k)}</div>` + marcas(k, 104, 20, 9.6), 0, i * 81, 69)).join('') + accion('libera', W, forma([[0, 0, 24], [184, 0, 16], [120, C, 16], [0, C, 24]]), 0, 162, C, 0, 150) + accion('juego', W, forma([[197, 0, 16], [W, 0, 24], [W, C, 24], [133, C, 16]]), 0, 162, C, 162, 150, 'de')
  };
  /* los dos botones del monitor con su nombre, para las tallas grandes */
  function accion(k, w, d, x, y, h, bx, bw, cl = '') { const l = k === 'libera'; return pieza(l ? 'ac' : '', w, d, '', x, y, h) + `<button class="b-${k} acn ${cl} ${h > 100 ? 'alta' : ''}" title="${l ? 'Duerme las pestañas de fondo que no suenan' : 'Duerme las pestañas de fondo y las silencia'}" style="left:${x + bx}px;top:${y}px;width:${bw}px;height:${h}px;${l ? 'color:var(--accent-fg)' : ''}">${I(l ? 'arrow-path' : 'play')}<span>${w > C || h > 100 ? (l ? 'Liberar<br> memoria' : 'Modo<br> juego') : (l ? 'Liberar' : 'Juego')}</span></button>`; }
  window.renderMonitorW = function (body) {
    body.classList.add('ho', 'ho-mon'); body.innerHTML = MON[suya(body, ['liquido', 'marcas']) + suf(body)]();
    const al = (q, f) => body.querySelectorAll(q).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); if (!editando()) f(); }; });
    al('.b-juego', modoJuego); al('.b-libera', liberaMemoria);
    monTimer = relojHub(monTimer, actualizaMonitor, 3000); requestAnimationFrame(actualizaMonitor);
  };
  window.actualizaMonitor = async function () {
    if (!widgets.some((w) => w.type === 'monitor')) { clearInterval(monTimer); monTimer = null; return; }
    if (!els.hub.classList.contains('active')) return;
    const st = await window.navirisApp.sysStats().catch(() => null); if (!st) return;
    const val = { ram: Math.round(st.ramUso), cpu: Math.round(Math.min(100, st.appCpu)) }, pon = (n, k, v) => { if (n && n.style[k] !== v) n.style[k] = v; };
    document.querySelectorAll('.ho-mon').forEach((el) => {
      for (const k of ['ram', 'cpu']) { const n = el.querySelector('.v-' + k); if (n.textContent !== String(val[k])) n.textContent = val[k];
        el.querySelector('.ar-' + k)?.setAttribute('stroke-dasharray', `${val[k]} 100`);
        const m = el.querySelectorAll(`.mk-${k} path`); m.forEach((p, i) => p.classList.toggle('on', (i + .5) / m.length * 100 <= val[k] || (i === 0 && val[k] > 0))); }
      pon(el.querySelector('.lq g'), 'transform', `translateY(${C * (1 - val.ram / 100)}px)`); pon(el.querySelector('.pl g'), 'transform', `scaleY(${.35 + Math.min(1, val.cpu / 40) * .65})`);
      el.title = `Naviris usa ${st.appMb >= 1024 ? (st.appMb / 1024).toFixed(1) + ' GB' : st.appMb + ' MB'} en ${st.procesos} procesos`;
    });
  };

  /* ===== autenticador: huella grabada en el cristal al estar bloqueado, lista al abrir ===== */
  const crestas = Array.from({ length: 15 }, (_, i) => { const r = 6 + i * 9.2, h = r * 1.22, k = (x) => (Math.sin(i * 12.9898 + x * 78.233) * 43758.5453 % 1 + 1) % 1; return `<path d="M${-r} ${150 - i * 3}C${-r} 90 ${-r - 2} 40 ${-r} 0A${r} ${h} 0 0 1 ${r} 0C${r + 3} 50 ${r + 1} 95 ${r - 12} 160" pathLength="100" stroke-dasharray="${(14 + k(1) * 22).toFixed(1)} 2.6 ${(20 + k(2) * 24).toFixed(1)} 2.6 ${(9 + k(3) * 12).toFixed(1)} 2.6 100" stroke-dashoffset="${(-k(4) * 6).toFixed(1)}"/>`; }).join('');
  const huella = `<svg class="hu-g" width="${W}" height="${C}" aria-hidden="true"><defs><radialGradient id="hgm" gradientUnits="userSpaceOnUse" cx="236" cy="72" r="132"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#fff" stop-opacity=".62"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><mask id="hgk" maskUnits="userSpaceOnUse" x="-60" y="-60" width="440" height="430"><rect x="-60" y="-60" width="440" height="430" fill="url(#hgm)"/></mask></defs><g mask="url(#hgk)"><g transform="translate(236 70) rotate(16)">${crestas}</g></g></svg>`;
  const parte = (t) => t.replace(/(\d{3})(?=\d)/, '$1 ');
  window.renderAuthW = function (body) {
    const api = window.navirisApp; clearInterval(authTimer); body.classList.add('hu');
    const pinta = async (entra) => {
      clearInterval(authTimer); authTimer = null;
      const e = await api.totpAvailable(), r = e.encryption && e.count && e.unlocked ? await api.totpCodes() : null, items = r && r.ok ? r.items : null; body.classList.toggle('entra', entra === true);
      if (!items) {
        // cerrado, vacío o sin el cifrado del sistema: la misma huella, y todo el widget es el botón
        const [tit, sub, que] = !e.encryption ? ['No disponible', 'Falta el cifrado del sistema'] : !e.count ? ['Sin cuentas', 'Toca para añadir', 'Añadir una cuenta al autenticador'] : [`${e.count} ${e.count === 1 ? 'cuenta' : 'cuentas'}`, 'Toca para abrir', 'Desbloquear el autenticador'];
        body.innerHTML = huella + `<p class="hu-tt">Autenticador</p><p class="hu-gr"><b>${tit}</b><span>${sub}</span></p>${que ? `<button class="hu-ab" aria-label="${que}"></button>` : ''}`;
        if (que) body.querySelector('.hu-ab').onclick = async (ev) => { ev.stopPropagation(); if (editando()) return; if (!e.count) { pideAlta(pinta); return; } if ((await api.totpUnlock()).ok) pinta(true); else toast('No se pudo verificar tu identidad'); };
        return;
      }
      body.innerHTML = `<p class="hu-tt">Autenticador</p><button class="hu-ic hu-mas" title="Añadir cuenta">${I('plus')}</button><button class="hu-ic hu-ce" title="Bloquear">${I('lock-closed')}</button><div class="hu-li">${items.map((it) => `<div class="hu-it" data-id="${it.id}" title="Clic para copiar"><span class="hu-em"><svg viewBox="0 0 42 42" aria-hidden="true"><circle cx="21" cy="21" r="17"/><circle class="hu-an" cx="21" cy="21" r="17" pathLength="100" stroke-dasharray="100" style="stroke-dashoffset:${(100 * (1 - it.restan / it.period)).toFixed(1)}"/></svg>${emblema2fa(it.issuer)}</span><span class="hu-nn">${escapeHtml(it.issuer)}${it.label ? `<small>${escapeHtml(it.label)}</small>` : ''}</span><b class="hu-co">${parte(it.code)}</b></div>`).join('')}</div>`;
      body.querySelectorAll('.hu-it').forEach((el) => {
        const copia = () => { const n = el.querySelector('.hu-co').textContent.replace(/\s/g, ''); marcaSensible(n); window.navirisApp.clipWrite(n); toast('Código copiado'); };
        el.onclick = (e) => { e.stopPropagation(); if (!editando()) copia(); };
        el.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); const id = el.dataset.id, no = () => toast('No se pudo verificar tu identidad');
          showCtxMenu(e.clientX, e.clientY, [{ label: 'Copiar código', icon: 'clipboard', action: copia },
            { label: 'Copiar la cuenta para otro dispositivo', icon: 'key', action: async () => { const v = await window.navirisApp.totpReveal(id); if (!v.ok) return no(); marcaSensible(v.uri); window.navirisApp.clipWrite(v.uri); toast('Enlace de la cuenta copiado'); } }, { sep: true },
            { label: 'Eliminar', icon: 'trash', danger: true, action: async () => { const v = await window.navirisApp.totpDelete(id); if (!v.ok) return no(); toast('Código eliminado'); pinta(); } }]); };
      });
      body.querySelector('.hu-mas').onclick = (e) => { e.stopPropagation(); if (!editando()) pideAlta(pinta); };
      body.querySelector('.hu-ce').onclick = async (e) => { e.stopPropagation(); if (editando()) return; await api.totpLock(); pinta(); };
      window.nvsRepasa?.(body); authTimer = relojHub(authTimer, cuenta, 1000);
    };
    const cuenta = async () => {
      if (!document.body.contains(body)) { clearInterval(authTimer); return; }
      const e = await api.totpAvailable(), r = e.unlocked && e.count ? await api.totpCodes() : null; if (!r || !r.ok || r.items.length !== body.querySelectorAll('.hu-it').length) { pinta(); return; }
      r.items.forEach((it) => { const el = body.querySelector(`.hu-it[data-id="${it.id}"]`); if (!el) return; const n = el.querySelector('.hu-co'), x = parte(it.code); if (n.textContent !== x) n.textContent = x; el.querySelector('.hu-an').style.strokeDashoffset = (100 * (1 - it.restan / it.period)).toFixed(1); });
    };
    pinta();
  };

  /* ===== tarjeta: la de siempre o metida en su funda. Color, marca y número salen de la primera guardada, como hasta ahora ===== */
  const rec = (w, h, r) => forma([[0, 0, r], [w, 0, r], [w, h, r], [0, h, r]]);
  const chip = (x, y, w) => `<i class="cp" style="left:${x}px;top:${y}px;width:${w}px;height:${w * .73}px"></i>`, num = (x, y, n) => `<span class="pu" data-n="${n}" style="left:${x}px;top:${y}px">${'<i>••••</i>'.repeat(n)}</span>`;
  const plas = (w, h, t, x, y, r) => pieza('tj0', w, rec(w, h, r), `<i class="gra"></i>${t}`, x, y, h), hello = (x, y, t = 'Windows Hello') => `<span class="he" style="left:${x}px;bottom:${y}px">${I('key')}${t}</span>`, ver = (r, b, t = 'Ver tarjetas') => `<button class="ve" style="right:${r}px;bottom:${b}px">${t}</button>`;
  const solapa = (w, y, r, h = 150) => { const x = w / 2; return `M0 ${y + 14}A14 14 0 0 1 14 ${y}L${x - r - 9} ${y}C${x - r + 1} ${y} ${x - r + 2} ${y + 11} ${x} ${y + 11}S${x + r - 1} ${y} ${x + r + 9} ${y}L${w - 14} ${y}A14 14 0 0 1 ${w} ${y + 14}L${w} ${h - 24}A24 24 0 0 1 ${w - 24} ${h}L24 ${h}A24 24 0 0 1 0 ${h - 24}Z`; };
  const TAR = {
    siempre: () => pieza('', W, rec(W, C, 24)) + plas(292, 90, chip(16, 14, 30) + num(16, 47, 3) + '<b class="nv" style="right:15px;bottom:11px"></b>', 10, 10, 16) + hello(20, 17) + ver(12, 11),
    siempre1: () => pieza('', C, rec(C, C, 24)) + plas(130, 86, chip(14, 13, 27) + num(14, 42, 2) + '<b class="nv" style="right:13px;bottom:9px"></b>', 10, 10, 16) + hello(17, 17, '') + ver(10, 10, 'Ver'),
    funda: () => plas(296, 134, chip(18, 17, 32) + num(18, 55, 3) + '<b class="nv" style="right:18px;top:17px"></b>', 8, 0, 20) + pieza('', W, solapa(W, 92, 23)) + hello(20, 18) + ver(12, 12),
    funda1: () => plas(138, 134, chip(16, 15, 28) + num(16, 50, 2) + '<b class="nv" style="right:15px;top:15px"></b>', 6, 0, 20) + pieza('', C, solapa(C, 90, 18)) + hello(18, 17, '') + ver(10, 10, 'Ver'),
    siempre2: () => pieza('', W, caja4(W, W), '', 0, 0, W) + plas(292, 188, chip(20, 20, 40) + num(20, 88, 3) + '<b class="nv" style="right:20px;bottom:17px"></b>', 10, 10, 16) + '<b class="tx tn" style="left:20px;top:217px"></b>' + hello(20, 24) + ver(12, 16),
    funda2: () => plas(296, 240, chip(22, 22, 42) + num(22, 92, 3) + '<b class="nv" style="right:22px;top:24px"></b>', 8, 0, 20) + pieza('', W, solapa(W, 178, 26, W), '', 0, 0, W) + '<b class="tx tn" style="left:20px;top:210px"></b>' + hello(20, 24) + ver(12, 16)
  };
  window.renderWalletW = function (body) {
    body.classList.add('ho', 'ho-tar'); body.innerHTML = TAR[suya(body, ['siempre', 'funda']) + suf(body)]();
    const tj = body.querySelector('.tj0'), nv = body.querySelector('.nv'), pu = body.querySelector('.pu'); nv.textContent = 'Naviris'; nv.classList.add('logotipo');
    body.onclick = async (e) => { e.stopPropagation(); if (editando()) return; const i = await window.navirisApp.pwAvailable(); if (!i.encryption) { toast('El cifrado seguro no está disponible en este sistema'); return; } switchPwTab(true); togglePwPanel(true); };
    window.navirisApp.cardsList().then((l) => { const c = l && l[0], tn = body.querySelector('.tn'); if (tn) tn.textContent = c ? (l.length === 1 ? '1 tarjeta guardada' : l.length + ' tarjetas guardadas') : 'Sin tarjetas guardadas'; if (!c || !body.isConnected) return; const m = TARJETAS[c.brand];
      if (m) { tj.style.background = m.bg; tj.style.color = m.fg; }
      nv.classList.remove('logotipo'); nv.innerHTML = m && m.mc ? `<span class="wl-logo">${LOGO_MC}</span>` : escapeHtml((m && m.word) || c.brand); nv.classList.toggle('visa', !!(m && m.cls === 'visa')); if (body.classList.contains('t-1x1')) { nv.style.bottom = 'auto'; nv.style.top = '14px'; }
      pu.innerHTML = `<i>••••</i><b>${escapeHtml(c.last4)}</b>${pu.dataset.n === '3' ? `<small>${String(c.expMonth).padStart(2, '0')}/${String(c.expYear).slice(-2)}</small>` : ''}`; }).catch(() => {});
  };

  /* ===== dock de accesos: cuatro formas. Los accesos son los de siempre (makeDialEl) ===== */
  const DOCKS = { siempre: 'El de siempre', redondo: 'Redondo', diagonal: 'Diagonal', viva: 'Repisa viva' }, dk = els.hubDock;
  const ANTES = { contenedor: 'siempre', repisa: 'viva' };   // los dos nombres de hasta 3.0.2-dev.8
  const estiloDock = () => { const e = store.get('naviris.dockEstilo', 'siempre'), k = ANTES[e] || e; return DOCKS[k] ? k : 'siempre'; };
  const n2 = (x) => x.toFixed(2);
  /* la repisa se hunde con una silueta que baja por la máscara: --dx dice dónde y --dy cuánto (el CSS los anima) */
  for (const n of ['--dx', '--dy']) try { CSS.registerProperty({ name: n, syntax: '<length>', inherits: true, initialValue: '0px' }); } catch { }
  const HUECO = 'M0 0C8 0 13 5 14.5 13C20 30 28 39 45 39S70 30 75.500 13C77 5 82 0 90 0', urlSvg = (t) => `url('data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 40" preserveAspectRatio="none">${t}</svg>`)}')`;
  let repisaEn = null;
  const ponRepisa = (c, e) => { const cu = dk.querySelector('.dk-f'); if (!cu) return; const f = dk.offsetHeight / 74; cu.style.setProperty('--dx', n2(c - 45 * f) + 'px'); cu.style.setProperty('--dy', n2(e ? 0 : -41 * f) + 'px'); };
  document.documentElement.style.setProperty('--hueco', urlSvg(`<path d="${HUECO}Z"/>`));
  function formasDock() {
    const e = estiloDock(), W2 = dk.offsetWidth, H = dk.offsetHeight, d1 = dk.querySelector('.dial'); dk.querySelectorAll('.dk-f, .dk-p').forEach((x) => x.remove()); repisaEn = null;
    if (!W2 || !d1) return;
    if (e === 'redondo') { const r = H / 2, cx = W2 - r, R = r + 12, f = 9, dx = Math.sqrt((R + f) ** 2 - (r - f) ** 2), xc = cx - dx, k = R / (R + f), tx = cx - dx * k, ty = r - (r - f) * k;
      dk.insertAdjacentHTML('afterbegin', `<div class="ho dk-f">${pieza('', W2, `M${r} 0L${xc} 0A${f} ${f} 0 0 1 ${tx} ${ty}A${R} ${R} 0 0 0 ${tx} ${H - ty}A${f} ${f} 0 0 1 ${xc} ${H}L${r} ${H}A${r} ${r} 0 0 1 ${r} 0Z`, '', 0, 0, H)}${pieza('mas', H, `M${r} 0A${r} ${r} 0 1 1 ${r - .1} 0Z`, '', W2 - H, 0, H)}</div>`); }
    if (e === 'diagonal') { const t = d1.offsetWidth, q = H * .427, l = [...dk.querySelectorAll('.dial')], r = Math.min(24, t * .33);
      l.forEach((el, i) => { const a = 1.5 * q, b = t + 1.5 * q, izq = i === 0, der = i === l.length - 1, d = forma([izq ? [q, 0, r] : [a, 0, 10], der ? [q + t, 0, r] : [b, 0, 10], der ? [q + t, H, r] : [b - q, H, 10], izq ? [q, H, r] : [a - q, H, 10]]); el.insertAdjacentHTML('afterbegin', `<div class="ho dk-p">${pieza('', t + 2 * q, d, '', -q, 0, H)}</div>`); }); }
    if (e === 'viva') { dk.insertAdjacentHTML('afterbegin', `<div class="ho dk-f ya" style="--hs:${n2(90 * H / 74)}px ${n2(40 * H / 74)}px;--hr:${n2(20 * H / 74)}px"><div class="cu"></div></div>`); ponRepisa(W2 / 2, 0); }
  }
  dk.addEventListener('mouseover', (e) => { const d = e.target.closest('.dial'); if (estiloDock() === 'viva' && d) asoma(d); });
  dk.addEventListener('focusin', (e) => { const d = e.target.closest('.dial'); if (estiloDock() === 'viva' && d && d.matches(':focus-visible')) asoma(d); });
  const alisa = () => { if (repisaEn !== null) { ponRepisa(repisaEn, 0); repisaEn = null; } };
  dk.addEventListener('mouseleave', alisa); dk.addEventListener('focusout', alisa);
  function asoma(d) { if (editando()) { alisa(); return; } const c = d.offsetLeft + d.offsetWidth / 2, cu = dk.querySelector('.dk-f'); if (!cu || c === repisaEn) return;
    if (repisaEn === null) { cu.classList.add('ya'); ponRepisa(c, 0); void cu.offsetWidth; getComputedStyle(cu).getPropertyValue('--dx'); cu.classList.remove('ya'); }   // nace donde está el ratón, no viene resbalando
    ponRepisa(c, 1); repisaEn = c; }
  const pintaDock = renderDock;
  renderDock = function () {
    const e = estiloDock(); dk.classList.add('ho-dk'); for (const k in DOCKS) dk.classList.toggle('dk-' + k, k === e);
    pintaDock();
    const u = document.createElement('div'); u.className = 'w-tools dk-tools'; u.appendChild(botonForma('dock', Object.fromEntries(Object.entries(DOCKS).map(([k, n]) => [k, [n, DOCKSIL[k]]])), estiloDock, (k) => { store.set('naviris.dockEstilo', k); renderDock(); })); dk.appendChild(u);
    formasDock();
  };
  new ResizeObserver(formasDock).observe(dk);

  /* ===== botón «Elegir forma»: abre las que tiene ese widget, con su silueta ===== */
  const sil = (...p) => `<svg viewBox="-4 -4 320 158" aria-hidden="true">${p.map((x) => (Array.isArray(x) ? `<path d="${x[0]}" opacity="${x[1]}"/>` : `<path d="${x}"/>`)).join('')}</svg>`;
  const cj = (x, y, w, h, r) => `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`, ci = (x, y, r) => cj(x - r, y - r, 2 * r, 2 * r, r);
  const inc = (a, b, y, h, q) => forma([[a + q, y, 9], [b + q, y, 9], [b, y + h, 9], [a, y + h, 9]]);
  const FORMAS = [
    ['.w-user', (b) => renderUserCard(b), { circulo: ['Círculo', sil(redondo, [abraza, .45])], diagonal: ['Diagonal', sil(forma([[0, 0, 24], [184, 0, 16], [120, C, 16], [0, C, 24]]), [forma([[197, 0, 16], [W, 0, 24], [W, C, 24], [133, C, 16]]), .45])] }],
    ['.w-mon', (b) => renderMonitorW(b), { liquido: ['Líquido', sil([redondo, .45], 'M4 60C40 44 75 78 146 58A75 75 0 1 1 4 60Z', [ci(237, 75, 75), .45])], marcas: ['Marcas', sil([cj(0, 0, 224, 69, 22), .45], inc(240, 284, 0, 69, 28), [cj(0, 81, 190, 69, 22), .45], inc(206, 284, 81, 69, 28))] }],
    ['.w-wallet', (b) => renderWalletW(b), { siempre: ['La de siempre', sil([cj(0, 0, W, C, 24), .35], cj(12, 12, 288, 86, 16))], funda: ['Funda', sil(cj(10, 0, 292, 100, 20), [cj(0, 88, W, 62, 22), .5])] }]
  ];

  /* ===== el resto de widgets. Reloj, Ventana privada, Adorno y MOOVIN se quedan como estaban ===== */
  {
    const talla = (b) => { const m = /\bt-(\d+)x(\d+)/.exec(b.className); return m && [+m[1], +m[2]]; }, lado = (n) => n * C + (n - 1) * 12;   // sin talla aún: renderHub la pone después de pintar y vuelve a llamar
    /* hp = una sola pieza de cristal (la propia tarjeta); ho = varias piezas recortadas */
    const viste = (b, base, f, ...mas) => { b.classList.remove('ho', 'hp'); [...b.classList].forEach((k) => k.startsWith('f-') && b.classList.remove(k)); b.classList.add(base, 'f-' + f, ...mas); };
    const tt = (x, y, s, txt, o = {}) => `<div class="tx ${o.el ? 'el' : ''}" style="${o.r ? 'right' : 'left'}:${x}px;${o.b ? 'bottom' : 'top'}:${y}px;font-size:${s < 15.8 ? `max(${s}px,11px / var(--z,1))` : s + 'px'};font-weight:${o.w || 600};${o.o ? `opacity:${o.o};` : ''}${o.r ? 'text-align:right;' : ''}${o.mw ? `max-width:${o.mw}px;` : ''}${s > 26 ? 'letter-spacing:-.045em;line-height:1;' : s > 15 ? 'letter-spacing:-.02em;line-height:1.2;' : ''}">${txt}</div>`;
    const io = (n, x, y, s, o = 1, d = 'left') => `<span class="io" style="${d}:${x}px;top:${y}px;width:${s}px;height:${s}px;opacity:${o}">${I(n)}</span>`, nu = (n, s, u = '', cl = '') => `<b class="nu" style="font-size:${s}px"><i class="${cl}">${n}</i>${u ? `<small>${u}</small>` : ''}</b>`, cen = (h) => `<div class="ce cq">${h}</div>`;
    const ov = (w, h, s, cl = '') => `<svg class="ov ${cl}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${s}</svg>`, aro = (r, v, sw = 6) => ov(2 * r, 2 * r, ['r0', 'r1'].map((k) => `<circle class="${k}" cx="${r}" cy="${r}" r="${r - sw / 2 - 5}" pathLength="100" ${k === 'r1' ? `stroke-dasharray="${v} 100"` : ''} style="stroke-width:${sw}"/>`).join(''), 'aro');
    const onda = (w, h, p, a = 6) => ov(w, h, `<path style="transform:translateY(${n2(h * (1 - p))}px)" d="M0 0C${w * .2} ${-a * 2} ${w * .32} ${-a * 2} ${w * .5} 0S${w * .8} ${a * 2} ${w} 0V${h + 30}H0Z"/>`, 'agua');
    const dI = forma([[0, 0, 24], [184, 0, 16], [120, C, 16], [0, C, 24]]), dD = forma([[197, 0, 16], [W, 0, 24], [W, C, 24], [133, C, 16]]), dI2 = forma([[0, 0, 24], [120, 0, 16], [184, C, 16], [0, C, 24]]), dD2 = forma([[133, 0, 16], [W, 0, 24], [W, C, 24], [197, C, 16]]);
    const espejo = `M165 0L24 0A24 24 0 0 0 0 24L0 126A24 24 0 0 0 24 150L165 150A10 10 0 0 0 172.4 133.3A87 87 0 0 1 172.4 16.7A10 10 0 0 0 165 0Z`;
    const mue = (w, h) => `M24 0H${w - 24}A24 24 0 0 1 ${w} 24V${h - 63.6}A10 10 0 0 1 ${w - 13.33} ${h - 54.17}A32 32 0 0 0 ${w - 54.17} ${h - 13.33}A10 10 0 0 1 ${w - 63.6} ${h}H24A24 24 0 0 1 0 ${h - 24}V24A24 24 0 0 1 24 0Z`;
    const pes = (w, h, tw, th) => `M24 0H${tw - 26}C${tw - 6} 0 ${tw - 10} ${th} ${tw + 14} ${th}H${w - 24}A24 24 0 0 1 ${w} ${th + 24}V${h - 24}A24 24 0 0 1 ${w - 24} ${h}H24A24 24 0 0 1 0 ${h - 24}V24A24 24 0 0 1 24 0Z`;
    const may = (s) => s.charAt(0).toUpperCase() + s.slice(1), fch = (d, o) => may(d.toLocaleDateString('es', o)), libre = (e) => { e.stopPropagation(); return !editando(); };

    /* fecha: la semana en curso, o la hoja del calendario */
    window.renderDate = function (b) {
      if (!talla(b)) return; const f = suya(b, ['semana', 'hoja']), d = new Date(), y = d.getFullYear(), dia = fch(d, { weekday: 'long' }), k = (d.getDay() + 6) % 7; b.dataset.dia = d.toDateString();
      if (f === 'semana') { viste(b, 'hp', f); b.innerHTML = tt(20, 17, 16, fch(d, { month: 'long' }), { w: 700 }) + tt(20, 19, 13, dia, { r: 1, o: .74 }) + `<div class="sm">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((l, i) => `<div class="${i === k ? 'hoy' : i < k ? 'ya' : ''}"><i>${l}</i><b>${new Date(y, d.getMonth(), d.getDate() - k + i).getDate()}</b></div>`).join('')}</div>`; return; }
      const n = Math.round((Date.UTC(y, d.getMonth(), d.getDate()) - Date.UTC(y, 0, 0)) / 864e5), T = new Date(y, 1, 29).getMonth() === 1 ? 366 : 365; viste(b, 'ho', f, 'quieto');
      b.innerHTML = pieza('', C, caja4(C, C), `<div class="faj">${d.toLocaleDateString('es', { month: 'short' }).replace('.', '').slice(0, 3).toUpperCase()}</div><div class="ce" style="top:42px">${nu(d.getDate(), 76)}</div>`) + pieza('', C, caja4(C, C), tt(18, 18, 17, dia, { w: 700 }) + tt(18, 41, 12.5, y, { o: .74 }) + tt(18, 37, 12.5, `Día ${n} de ${T}`, { b: 1, o: .78 }) + `<div class="ba" style="left:18px;right:18px;bottom:20px"><i style="width:${n2(n / T * 100)}%"></i></div>`, 162);
    };

    /* clima y región: los datos los trae la función de siempre, en una caja aparte */
    const CLIMA = {
      circulo: (T) => pieza('', C, redondo, io(T.i, 43, 43, 64)) + pieza('', W, abraza, tt(180, 25, 50, T.t + '°') + tt(181, 79, T.d.length > 14 ? 13 : 14, T.d, { w: 700, mw: 122 }) + tt(181, 101, 12.5, `${T.v} km/h · ${T.h} %`, { o: .74 })),
      circulo1: (T) => pieza('', C, redondo, cen(`<em style="width:32px;height:32px">${I(T.i)}</em>` + nu(T.t + '°', 46) + `<span>${T.d}</span>`)),
      circulo2: (T) => CLIMA.circulo(T) + pieza('', W, espejo, tt(20, 40, 18, T.c, { w: 700, mw: 122, el: 1 }) + tt(20, 68, 12.5, 'Viento', { o: .74 }) + tt(20, 85, 14, T.v + ' km/h', { w: 700 }), 0, 162) + pieza('', C, redondo, aro(75, T.h) + cen(nu(T.h, 40, '%') + '<span>Humedad</span>'), 162, 162),
      diagonal: (T) => pieza('', W, dI, tt(20, String(T.t).length > 2 ? 28 : 24, String(T.t).length > 2 ? 58 : 72, T.t + '°') + tt(23, 18, 13, T.d, { b: 1, w: 700, mw: 100 })) + pieza('', W, dD, io(T.i, 20, 20, 38, 1, 'right') + tt(20, 18, 12.5, `<b class="cl-c">${T.c}</b><i>${T.v} km/h<br>${T.h} % hum.</i>`, { r: 1, b: 1 })),
      diagonal1: (T) => pieza('', C, forma([[0, 0, 24], [C, 0, 24], [C, 48, 14], [48, C, 14], [0, C, 24]]), tt(18, 20, 46, T.t + '°')) + pieza('ac', C, forma([[C, 65, 14], [C, C, 24], [65, C, 14]]), io(T.i, 104, 104, 30)),
      diagonal2: (T) => CLIMA.diagonal(T) + pieza('', W, dI2, tt(20, 18, 12.5, 'Viento', { o: .74 }) + tt(20, 18, 34, `${T.v}<small> km/h</small>`, { b: 1 }), 0, 162) + pieza('', W, dD2, tt(20, 18, 12.5, 'Humedad', { r: 1, o: .74 }) + tt(20, 18, 34, `${T.h}<small> %</small>`, { r: 1, b: 1 }), 0, 162),
      liquido: (T) => pieza('', C, redondo, onda(C, C, Math.min(.9, T.h / 100)) + cen(nu(T.h, 46, '%') + '<span>Humedad</span>')) + pieza('', C, redondo, cen(`<em style="width:32px;height:32px">${I(T.i)}</em>` + nu(T.t + '°', 46) + `<span>${T.d}</span>`), 162),
      liquido1: (T) => pieza('', C, redondo, onda(C, C, Math.min(.9, T.h / 100)) + cen(`<em style="width:30px;height:30px">${I(T.i)}</em>` + nu(T.t + '°', 46) + `<span>${T.d}</span>`)),
      liquido2: (T) => CLIMA.liquido(T) + pieza('', C, redondo, cen(`<em style="width:30px;height:30px">${I('wx-viento')}</em>` + nu(T.v, 40) + '<span>km/h</span>'), 0, 162) + pieza('', C, redondo, cen(`<em style="width:30px;height:30px">${I('map-pin')}</em><span class="el" style="max-width:120px;font-size:max(15px,11px / var(--z,1));opacity:1">${T.c}</span>`), 162, 162)
    };
    const mapa = (() => { let s = ''; for (let i = 1; i <= 10; i++) { let d = ''; for (let a = 0; a <= 360; a += 9) { const r = a * Math.PI / 180, k = i * 15 * (1 + .16 * Math.sin(r * 2 + i * .32) + .1 * Math.cos(r * 3 - i * .22)); d += `${a ? 'L' : 'M'}${n2(232 + k * 1.18 * Math.cos(r))} ${n2(70 + k * Math.sin(r))}`; } s += `<path d="${d}Z" opacity="${n2(.75 - i * .055)}"/>`; } return ov(W, C, s, 'topo'); })();
    const traeClima = loadWeather;
    loadWeather = async function (b, que) {
      if (!talla(b)) return; const reg = que === 'region', pon = (T) => {
        if (reg) { viste(b, 'hp', 'mapa'); b.innerHTML = mapa + `<div class="vel"></div>` + (T.c.length > 13 ? tt(20, 19, 18, T.c, { w: 700, mw: 176 }) : tt(20, 19, 25, T.c, { w: 700, mw: 180, el: 1 })) + tt(20, 18, 12.5, T.d, { b: 1, o: .82, mw: 190 }) + `<span class="bt ac" style="left:211px;top:49px;width:42px;height:42px">${I('map-pin')}</span>`; return; }
        viste(b, 'ho', suya(b, ['circulo', 'diagonal', 'liquido'])); b.innerHTML = CLIMA[suya(b, ['circulo', 'diagonal', 'liquido']) + suf(b)](T); b.title = T.c ? 'Ver el pronóstico de ' + T.c : ''; b.onclick = (e) => { if (libre(e) && T.c) navigateActive(window.naviBuscadores.urlDeBusqueda(settings.buscador, 'clima ' + T.c)); };
      }, nada = (d) => (reg ? { c: 'Tu región', d } : { t: '–', d, i: 'wx-nublado', v: '–', h: 0, c: '' });
      const listo = () => geoCache && (reg || wxCache); if (!listo()) pon(nada('Cargando…'));
      await traeClima(document.createElement('div'), que); if (!b.isConnected) return;
      if (!listo()) { pon(nada('Sin conexión')); return; }
      const g = geoCache, x = wxCache, e = escapeHtml; if (reg) { pon({ c: e(g.city || '—'), d: [g.region !== g.city && g.region, g.country_name].filter(Boolean).map(e).join('<br>') }); return; }
      const [d, i] = WMO(x); pon({ t: Math.round(x.temperature_2m), d, i, v: Math.round(x.wind_speed_10m || 0), h: Math.round(x.relative_humidity_2m || 0), c: e(g.city || '') });
    };

    /* buscador: el formulario de siempre sobre cuatro barras de 64 px */
    const BH = 64, BUS = {
      redondo: (w) => { const r = 32, cx = w - r, R = 44, f = 9, dx = Math.sqrt((R + f) ** 2 - (r - f) ** 2), xc = cx - dx, k = R / (R + f), tx = cx - dx * k, ty = r - (r - f) * k; return pieza('', w, `M${r} 0L${n2(xc)} 0A${f} ${f} 0 0 1 ${n2(tx)} ${n2(ty)}A${R} ${R} 0 0 0 ${n2(tx)} ${n2(BH - ty)}A${f} ${f} 0 0 1 ${n2(xc)} ${BH}L${r} ${BH}A${r} ${r} 0 0 1 ${r} 0Z`, '', 0, 0, BH); },
      diagonal: (w) => pieza('', w, forma([[0, 0, 22], [w - 74, 0, 12], [w - 101, BH, 12], [0, BH, 22]]), '', 0, 0, BH) + pieza('ac', 89, forma([[27, 0, 12], [89, 0, 22], [89, BH, 22], [0, BH, 12]]), '', w - 89, 0, BH),
      siempre: (w) => pieza('', w, caja4(w, BH, 22), '', 0, 0, BH),
      viva: (w) => pieza('', w, `M20 0H26C32 0 35 4 36.5 10C41 26 50 34 66 34S91 26 95.5 10C97 4 100 0 106 0H${w - 20}A20 20 0 0 1 ${w} 20V44A20 20 0 0 1 ${w - 20} 64H20A20 20 0 0 1 0 44V20A20 20 0 0 1 20 0Z`, '', 0, 0, BH)
    };
    const busca = (b) => {
      const z = talla(b), fm = b.querySelector('form'); if (!z || !fm) return; const f = suya(b, Object.keys(BUS)), w = lado(z[0]); viste(b, 'ho', f, 'hb'); b.classList.toggle('corta', z[0] < 3);
      b.querySelectorAll('.hw-f, .hb-ir').forEach((x) => x.remove()); b.insertAdjacentHTML('afterbegin', `<div class="hw-f">${BUS[f](w)}</div>`); if (f === 'siempre') return;
      const n = document.createElement('button'); n.type = 'button'; n.className = 'hb-ir'; n.title = 'Buscar'; n.innerHTML = I(f === 'diagonal' ? 'arrow-right' : 'magnifying-glass'); fm.appendChild(n);
      n.onclick = (e) => { if (!libre(e)) return; const i = fm.querySelector('input'); if (i.value.trim()) fm.requestSubmit(); else i.focus(); };
    };

    /* notas: la misma lista guardada (naviris.notas2) */
    window.renderNotasW = function (b) {
      const z = talla(b); if (!z) return; const f = suya(b, ['una', 'libreta', 'esquina']), w = lado(z[0]), h = lado(z[1]), baja = z[1] === 1, th = baja ? 34 : 46; viste(b, f === 'una' ? 'hp' : 'ho', f, 'hn'); b.classList.toggle('baja', baja);
      const pinta = (foco) => {
        const l = notasLista(), n = l.filter((x) => !x.ok).length, cuenta = n ? `${n} ${n === 1 ? 'pendiente' : 'pendientes'}` : 'Nada pendiente', guarda = (g) => { store.set('naviris.notas2', g); pinta(); };
        b.innerHTML = (f === 'una' ? '' : `<div class="hw-f">${f === 'libreta' ? pieza('', w, pes(w, h, 138, th), '', 0, 0, h) + pieza('', w - 160, caja4(w - 160, th - 10, (th - 10) / 2), `<div class="ce cq"><span>${cuenta}</span></div>`, 160, 0, th - 10) : pieza('', w, mue(w, h), '', 0, 0, h)}</div>`)
          + (f === 'esquina' ? `<div class="cab"><b>${n}</b><span>por hacer</span></div>` : `<div class="cab"><b>Notas</b><span>${cuenta}</span></div>`)
          + `<div class="nt-lista">${l.map((x, i) => `<label class="nt-i${x.ok ? ' ok' : ''}"><input type="checkbox" data-i="${i}"${x.ok ? ' checked' : ''}/><i class="ck">${x.ok ? I('check') : ''}</i><span class="nt-t">${escapeHtml(x.t)}</span><button type="button" class="nt-x" data-i="${i}" title="Quitar">${I('x-mark')}</button></label>`).join('') || '<p class="vac">Nada apuntado todavía</p>'}</div><div class="nt-add"><input type="text" placeholder="Nueva tarea…" maxlength="120" aria-label="Nueva tarea"/><button type="button" class="mas" title="Añadir">${I('plus')}</button></div>`;
        const i = b.querySelector('.nt-add input'), alta = () => { const t = i.value.trim(); if (!t) { i.focus(); return; } const g = notasLista(); g.push({ t, ok: false }); store.set('naviris.notas2', g); pinta(true); };
        b.querySelector('.mas').onclick = (e) => { if (libre(e)) alta(); }; i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') alta(); };
        b.querySelectorAll('.nt-i input').forEach((k) => { k.onchange = (e) => { e.stopPropagation(); const g = notasLista(); g[+k.dataset.i].ok = k.checked; guarda(g); }; });
        b.querySelectorAll('.nt-x').forEach((k) => { k.onclick = (e) => { e.preventDefault(); if (!libre(e)) return; const g = notasLista(); g.splice(+k.dataset.i, 1); guarda(g); }; });
        window.nvsRepasa?.(b); if (foco) { const li = b.querySelector('.nt-lista'); li.scrollTop = li.scrollHeight; b.querySelector('.nt-add input').focus(); }
      };
      pinta();
    };

    /* portapapeles: la lista de siempre, con un dibujo según lo que copiaste */
    const pintaLista = pintaClip;
    pintaClip = function () {
      pintaLista(); document.querySelectorAll('.w-clip.hp .clip-i').forEach((r) => { const s = r.querySelector('span'), x = s.textContent, col = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(x), url = /^https?:\/\/\S+$/i.test(x); r.title = x; if (url) s.textContent = x.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').replace(/\//g, '/\u200b');
        r.insertAdjacentHTML('afterbegin', col ? '<i class="co"></i>' : `<em>${I(url ? 'link' : 'text-cursor')}</em>`); if (col) r.firstChild.style.background = x; r.insertAdjacentHTML('beforeend', `<em class="fin">${I('copy')}</em>`); });
    };
    const clip = (b) => { viste(b, 'hp', 'una'); b.querySelector('.clip-x').innerHTML = I('trash'); };

    /* descargas: anillo o líquido con la que está en curso; en reposo, las de hoy */
    window.renderDescargasW = function (b) {
      const z = talla(b); if (!z) return; const f = suya(b, ['circulo', 'liquido']), h = lado(z[1]), li = '<div class="dlw-lista"><p class="vac">Leyendo descargas…</p></div>', oc = `<div hidden>${li}</div>`; viste(b, f === 'circulo' ? 'ho' : 'hp', f, 'hd');
      const cifra = (s) => `<b class="nu" style="font-size:${s}px"><i class="hd-n">–</i><small class="hd-u"></small></b>`, nom = '<div class="hd-a">Descargas</div>';
      b.innerHTML = (f === 'circulo' ? pieza('', C, redondo, aro(75, 0, 8) + cen(cifra(44) + '<span class="hd-h">hoy</span>')) + (z[0] > 1 ? pieza('', W, abraza, `<div class="tx" style="left:181px;top:43px;width:118px">${nom}<p class="hd-s"></p><p class="hd-s hd-t"></p></div>`) : '') + (z[1] > 1 ? pieza('', W, caja4(W, h - 162), li, 0, 162, h - 162) : oc)
        : onda(lado(z[0]), h, 0, z[0] > 1 ? 9 : 6) + (z[0] > 1 ? `<div class="tx" style="left:20px;top:18px;width:200px">${nom}</div><div class="tx hd-s hd-t" style="right:20px;top:19px"></div><div class="tx" style="left:20px;top:41px">${cifra(z[1] > 1 ? 68 : 60)}</div>` : cen(cifra(48) + '<span class="hd-h">hoy</span>')) + (z[1] > 1 ? li : oc)) + '<button class="hd-ir" title="Panel de descargas" aria-label="Panel de descargas"></button>';
      b.querySelector('.hd-ir').onclick = (e) => { if (libre(e)) toggleDownloadsPage(); }; actualizaDescargasW(); llenaHoyDescargas(b);
    };
    window.llenaHoyDescargas = function (b) {
      const li = b.querySelector('.dlw-lista'); if (!li) return;
      window.navirisApp.listDownloadFiles().then((l) => { const cero = new Date().setHours(0, 0, 0, 0), hoy = (l || []).filter((x) => x.mtime >= cero); b.dataset.hoy = hoy.length;
        li.innerHTML = hoy.map((x) => `<button class="dlw-r" data-n="${escapeHtml(x.name)}" title="${escapeHtml(x.name)}"><i class="ex">${escapeHtml((/\.([^.]{1,4})$/.exec(x.name) || [0, 'doc'])[1])}</i><span>${escapeHtml(x.name)}</span></button>`).join('') || '<p class="vac">Hoy no has descargado nada</p>';
        li.querySelectorAll('.dlw-r').forEach((r) => { r.onclick = (e) => { if (libre(e)) window.navirisApp.openDownloadFile(r.dataset.n); }; }); recortaFilas(li, '.dlw-r'); actualizaDescargasW();
      }).catch(() => { li.innerHTML = '<p class="vac">No se pudo leer la carpeta</p>'; });
    };
    window.actualizaDescargasW = function () {
      const a = [...dlVivo.values()].reverse().find((m) => m.state === 'progressing' || m.state === 'started'), p = a && a.total ? Math.min(100, Math.round(a.received / a.total * 100)) : null, pon = (b, q, v) => { const n = b.querySelector(q); if (n && n.textContent !== String(v)) n.textContent = v; };
      document.querySelectorAll('.w-dlw.hd').forEach((b) => { const n = +b.dataset.hoy || 0, w = b.querySelector('.agua path');
        pon(b, '.hd-n', a ? (p == null ? '…' : p) : n); pon(b, '.hd-u', a && p != null ? '%' : ''); pon(b, '.hd-a', a ? a.name || 'Descargando…' : 'Descargas'); pon(b, 'p.hd-s', a ? 'En curso' : n === 1 ? '1 archivo hoy' : n + ' archivos hoy'); pon(b, '.hd-t', a ? 'Hoy ' + n : b.querySelector('p.hd-s') ? '' : 'Hoy'); pon(b, '.hd-h', a ? '' : 'hoy');
        const r = b.querySelector('.r1'); if (r) { r.setAttribute('stroke-dasharray', `${a ? p ?? 30 : 0} 100`); r.style.opacity = a ? 1 : 0; } if (w) w.style.transform = `translateY(${n2(w.ownerSVGElement.height.baseVal.value * (a ? 1 - (p ?? 30) / 100 : 1) + (a ? 0 : 24))}px)`; });
    };

    /* Spotify: los mandos de siempre, recolocados sobre la portada o sobre la onda */
    const montaSpotify = renderSpotify, pintaEstado = pintaSpotify;
    const crestasDe = (t) => { let k = 7; for (const c of t || 'Spotify') k = (k * 31 + c.charCodeAt(0)) >>> 0; return Array.from({ length: 31 }, (_, i) => { k = (k * 1103515245 + 12345) >>> 0; return 6 + (k >>> 16) % 14 + 10 * Math.abs(Math.sin(i * .42)); }); };
    const trazos = (t) => crestasDe(t).map((h, i) => `<path d="M${n2(272 / 31 * (i + .5))} ${n2(35 - h)}V${n2(35 + h)}"/>`).join('');
    renderSpotify = function (b) {
      const z = talla(b); if (!z) return; if (!b._sp) { b._sp = true; montaSpotify(b); } const f = suya(b, ['portada', 'ondas']); viste(b, 'ho', f, 'hs', 'quieto'); b.querySelector('.hw-f')?.remove(); b.querySelectorAll('.hs-x').forEach((x) => x.remove());
      const lis = z[0] > 3 ? pieza('', W, caja4(W, W), '', 324, 0, W) : z[1] > 2 ? pieza('', W, caja4(W, C), '', 0, 324) : '';
      b.insertAdjacentHTML('afterbegin', `<div class="hw-f">${f === 'portada' ? pieza('', W, caja4(W, W), '', 0, 0, W) : pieza('', W, mue(W, W), '', 0, 0, W)}${lis}</div>`);
      if (f === 'portada') b.querySelector('.sp-art').insertAdjacentHTML('afterend', `<div class="hs-x">${pieza('', 288, caja4(288, 104, 18), '', 12, 196, 104)}${pieza('vo', 156, caja4(156, 36, 18), '', 144, 12, 36)}<div class="ba" style="left:30px;top:276px;width:130px"><i></i></div></div>`);
      else b.insertAdjacentHTML('beforeend', `<svg class="hs-x mk hs-on" width="272" height="70">${trazos()}</svg><span class="hs-x hs-p"></span><span class="hs-x hs-d"></span>`);
      if (b._st) pintaSpotify(b, ...b._st);
    };
    pintaSpotify = function (b, st, hayTab) {
      if (!b.querySelector('.sp-abre')) return;   // con dos Spotify a la vista, el segundo aún no está montado
      pintaEstado(b, st, hayTab); b._st = [st, hayTab]; if (!b.classList.contains('hs')) return; if (!st?.t) b.querySelector('.sp-sub').textContent = hayTab ? 'Pon algo para verlo aquí' : 'Tu música aquí';
      const seg = (x) => { const p = String(x || '').replace('-', '').split(':').map(Number); return p.length < 2 || p.some(isNaN) ? null : p.reduce((a, c) => a * 60 + c, 0); }, mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      const pos = seg(st?.pos); let dur = seg(st?.dur); if (dur != null && String(st.dur).startsWith('-')) dur += pos; const hay = !!st?.t && pos != null && dur > 0, k = hay ? Math.min(1, pos / dur) : 0; b.classList.toggle('sin-t', !hay); b.classList.toggle('sin-tab', !hayTab);
      const ba = b.querySelector('.hs-x .ba i'); if (ba) ba.style.width = n2(k * 100) + '%'; const on = b.querySelector('.hs-on'); if (!on) return;
      if (on.dataset.t !== (st?.t || '')) { on.dataset.t = st?.t || ''; on.innerHTML = trazos(st?.t); } on.querySelectorAll('path').forEach((x, i, l) => x.classList.toggle('on', hay && (i + .5) / l.length <= k)); b.querySelector('.hs-p').textContent = hay ? mmss(pos) : ''; b.querySelector('.hs-d').textContent = hay ? mmss(dur) : '';
    };

    /* calendario: el mes de siempre en una pieza, o el mes en puntos (un punto abre los recordatorios de ese día) */
    const mesEntero = renderCalendar;
    renderCalendar = function (b) {
      const z = talla(b); if (!z) return; const f = suya(b, ['una', 'puntos']), d = new Date(), y = d.getFullYear(), m = d.getMonth(), hoy = d.getDate(), dos = (n) => String(n).padStart(2, '0'); b.dataset.dia = d.toDateString();
      if (z[0] === 1) { viste(b, f === 'una' ? 'hp' : 'ho', f, 'hk', 'quieto'); const x = `<span>${fch(d, { weekday: 'long' })}</span>${nu(hoy, 58)}<span>${fch(d, { month: 'long' })}</span>`; b.innerHTML = f === 'una' ? cen(x) : pieza('', C, redondo, aro(75, hoy / new Date(y, m + 1, 0).getDate() * 100, 5) + cen(x)); return; }
      viste(b, 'hp', f, 'hk'); if (f === 'una') { mesEntero(b); return; }
      const pinta = () => { const con = new Set(recordatorios().map((r) => r.fecha)), hu = (new Date(y, m, 1).getDay() + 6) % 7;
        b.innerHTML = tt(18, 18, 92, hoy) + tt(20, 25, 17, fch(d, { weekday: 'long' }), { r: 1, w: 700 }) + tt(20, 48, 13.5, fch(d, { month: 'long' }), { r: 1, o: .74 }) + `<div class="pts">${'<s></s>'.repeat(hu)}${Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => { const k = `${y}-${dos(m + 1)}-${dos(i + 1)}`; return `<button data-k="${k}" title="${i + 1} de ${d.toLocaleDateString('es', { month: 'long' })}" class="${i + 1 < hoy ? 'on' : i + 1 === hoy ? 'hoy' : ''}${con.has(k) ? ' con' : ''}"><i></i></button>`; }).join('')}</div>`;
        b.querySelectorAll('.pts button').forEach((q) => { q.onclick = (e) => { if (!libre(e)) return; b.innerHTML = '<div class="hk-i"></div>'; mesEntero(b.firstChild); b.querySelector(`.cal-d[data-f="${q.dataset.k}"]`).click(); }; }); };
      pinta(); b._pt = pinta;   // la flecha de volver del formulario regresa a los puntos, no al mes
      if (!b._cap) { b._cap = true; b.addEventListener('click', (e) => { if (b.classList.contains('f-puntos') && e.target.closest('.cal-volver')) { e.stopPropagation(); b._pt(); } }, true); }
    };

    /* a medianoche cambian solos */
    const tic = tickClock; tickClock = function () { tic(); const d = new Date().toDateString(); document.querySelectorAll('.w-date[data-dia], .w-cal[data-dia]').forEach((b) => { if (b.dataset.dia !== d && !b.querySelector('.cal-form')) (b.classList.contains('w-date') ? renderDate : renderCalendar)(b); }); }; relojTimer = relojHub(relojTimer, tickClock, 10000);

    /* Gmail: la inicial de quien escribe */
    const correo = (b) => { viste(b, 'hp', 'una'); const ini = () => b.querySelectorAll('.ml-i:not(:has(.av))').forEach((r) => r.insertAdjacentHTML('afterbegin', `<i class="av">${escapeHtml((r.querySelector('.ml-de').textContent.trim()[0] || '·').toUpperCase())}</i>`)); new MutationObserver(ini).observe(b, { childList: true }); ini(); };

    const lin = (y, w, o = .5) => [cj(14, y, w, 12, 6), o];
    FORMAS.push(
      ['.w-date', (b) => renderDate(b), { semana: ['Semana', sil([cj(0, 0, W, C, 24), .3], ...[0, 1, 2, 3, 4, 5, 6].map((i) => [cj(16 + i * 41, 76, 32, 56, 12), i === 2 ? 1 : .45]))], hoja: ['Hoja', sil([cj(0, 0, C, C, 24), .45], 'M24 0H126A24 24 0 0 1 150 24V44H0V24A24 24 0 0 1 24 0Z', [cj(162, 0, C, C, 24), .45])] }],
      ['.w-wx', (b) => loadWeather(b, 'weather'), { circulo: ['Círculo', sil(redondo, [abraza, .45])], diagonal: ['Diagonal', sil(dI, [dD, .45])], liquido: ['Líquido', sil([redondo, .45], 'M4 60C40 44 75 78 146 58A75 75 0 1 1 4 60Z', [ci(237, 75, 75), .45])] }],
      ['.w-weather', (b) => loadWeather(b, 'region'), {}],
      ['.w-searchwrap', busca, { redondo: ['Redondo', sil([cj(0, 40, 226, 74, 37), .45], ci(275, 77, 37))], diagonal: ['Diagonal', sil([forma([[0, 40, 22], [232, 40, 10], [200, 114, 10], [0, 114, 22]]), .45], forma([[246, 40, 10], [W, 40, 22], [W, 114, 22], [214, 114, 10]]))], siempre: ['El de siempre', sil([cj(0, 40, W, 74, 24), .45], ci(40, 77, 15))], viva: ['Repisa viva', sil(['M20 50H36C62 50 52 96 96 96S130 50 156 50H292A20 20 0 0 1 312 70V104A20 20 0 0 1 292 124H20A20 20 0 0 1 0 104V70A20 20 0 0 1 20 50Z', .45], ci(96, 48, 34))] }],
      ['.w-notes', (b) => renderNotasW(b), { una: ['Una pieza', sil([cj(60, 0, 192, C, 24), .4], cj(80, 24, 90, 16, 8), cj(80, 62, 150, 12, 6), cj(80, 90, 120, 12, 6))], libreta: ['Libreta', sil(['M84 0H140C160 0 152 34 174 34H228A24 24 0 0 1 252 58V126A24 24 0 0 1 228 150H84A24 24 0 0 1 60 126V24A24 24 0 0 1 84 0Z', .4], cj(178, 0, 74, 24, 12), cj(80, 62, 150, 12, 6), cj(80, 90, 120, 12, 6))], esquina: ['Esquina', sil(['M84 0H228A24 24 0 0 1 252 24V78A10 10 0 0 1 240 88A40 40 0 0 0 190 138A10 10 0 0 1 180 150H84A24 24 0 0 1 60 126V24A24 24 0 0 1 84 0Z', .4], ci(228, 126, 24), cj(80, 24, 36, 40, 10), cj(80, 84, 90, 12, 6))] }],
      ['.w-clip', clip, {}],
      ['.w-dlw', (b) => renderDescargasW(b), { circulo: ['Círculo', sil('M45 0A45 45 0 1 1 44.9 0ZM45 14A31 31 0 1 0 45.1 14Z', [cj(100, 0, 212, 90, 22), .45], [cj(0, 100, W, 50, 20), .45])], liquido: ['Líquido', sil([cj(60, 0, 192, C, 24), .4], 'M60 66C100 46 130 46 156 66S212 86 252 66V126A24 24 0 0 1 228 150H84A24 24 0 0 1 60 126Z')] }],
      ['.w-sp', (b) => renderSpotify(b), { portada: ['Portada', sil([cj(60, 0, 192, C, 24), .45], cj(72, 88, 168, 50, 16))], ondas: ['Ondas', sil([cj(60, 0, 192, C, 24), .4], ...[22, 46, 70, 38, 60, 28, 50, 20].map((h, i) => cj(82 + i * 19, 75 - h / 2, 10, h, 5)))] }],
      ['.w-cal', (b) => renderCalendar(b), { una: ['Una pieza', sil([cj(60, 0, 192, C, 24), .4], ...Array.from({ length: 15 }, (_, i) => [cj(80 + (i % 5) * 32, 44 + Math.floor(i / 5) * 32, 22, 22, 8), i === 7 ? 1 : .45]))], puntos: ['Puntos', sil([cj(60, 0, 192, C, 24), .4], cj(80, 20, 60, 44, 12), ...Array.from({ length: 12 }, (_, i) => [ci(90 + (i % 6) * 27, 94 + Math.floor(i / 6) * 28, i === 7 ? 13 : 7), i === 7 ? 1 : .6]))] }],
      ['.w-xt', (b) => viste(b, 'hp', 'una'), {}], ['.w-mail', correo, {}]
    );
  }
  const DOCKSIL = { siempre: sil([cj(0, 40, W, 74, 24), .35], ...[0, 1, 2, 3].map((i) => cj(14 + i * 74, 52, 60, 50, 14))), redondo: sil([cj(0, 40, 228, 74, 37), .35], ...[0, 1, 2].map((i) => ci(37 + i * 70, 77, 25)), [ci(275, 77, 37), .5]), diagonal: sil(...[0, 1, 2, 3].map((i) => [inc(i * 76, i * 76 + 62, 42, 70, 26), i === 1 ? 1 : .45])), viva: sil(['M20 50H96C122 50 112 96 156 96S190 50 216 50H292A20 20 0 0 1 312 70V104A20 20 0 0 1 292 124H20A20 20 0 0 1 0 104V70A20 20 0 0 1 20 50Z', .45], ci(156, 48, 34)) };
  let caj = null; const cierraFormas = () => { caj?.remove(); caj = null; };
  addEventListener('pointerdown', (e) => { if (caj && !caj.contains(e.target) && !e.target.closest('.b-forma')) cierraFormas(); }, true);
  addEventListener('keydown', (e) => { if (caj && e.key === 'Escape') { e.stopPropagation(); cierraFormas(); } }, true); addEventListener('resize', cierraFormas);
  function abreFormas(bt, ops, cual, elige) {
    const r = bt.getBoundingClientRect(), otra = caj && caj.dataset.de === bt.dataset.de; cierraFormas(); if (otra) return;
    caj = document.createElement('div'); caj.className = 'ho-formas'; caj.dataset.de = bt.dataset.de; caj.setAttribute('role', 'radiogroup'); caj.setAttribute('aria-label', 'Elegir forma');
    caj.innerHTML = Object.entries(ops).map(([k, [n, sv]]) => `<button role="radio" data-k="${k}">${sv}<span>${n}</span></button>`).join(''); document.body.appendChild(caj);
    const marca = () => caj.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.k === cual())));
    caj.querySelectorAll('button').forEach((b) => { b.onclick = () => { elige(b.dataset.k); marca(); }; }); marca();
    const w = caj.offsetWidth, h = caj.offsetHeight, y = r.bottom + 8 + h > innerHeight - 8 ? r.top - 8 - h : r.bottom + 8; caj.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; caj.style.top = y + 'px';
  }
  const botonForma = (id, ops, cual, elige) => { const n = document.createElement('button'); n.className = 'b-forma'; n.dataset.de = id; n.title = 'Elegir forma'; n.innerHTML = I('swatch'); n.onclick = (e) => { e.stopPropagation(); abreFormas(n, ops, cual, elige); }; return n; };

  /* Tras cada pintada: la talla ya se conoce, y en Editar cada widget con varias formas lleva su botón */
  const pintaHub = renderHub;
  renderHub = function (...a) {
    pintaHub(...a);
    for (const [q, pon, ops] of FORMAS) document.querySelectorAll(q).forEach((b) => { pon(b); const id = b.closest('.widget').dataset.id, w = widgets.find((x) => x.id === id), h = b.parentElement.querySelector('.w-tools'); if (!w || !h || Object.keys(ops).length < 2) return;
      const n = botonForma(id, ops, () => suya(b, Object.keys(ops)), (k) => { w.forma = k; saveWidgets(); pon(b); });
      // con la rejilla pequeña, un cuarto botón en la fila tapaba el asa y la «x» del widget de al lado: va abajo, en su esquina
      if (encuadreHub && encuadreHub.s < .7) { const u = document.createElement('div'); u.className = 'w-tools suelto'; u.appendChild(n); b.parentElement.appendChild(u); } else h.insertBefore(n, h.children[1]); });
  };
})();
