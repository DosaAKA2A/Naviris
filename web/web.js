// Monta la web con lo que hay en contenido.js. La composición y la animación viven en web.css, luz.js y aquí.
(() => {
const EDITA = new URLSearchParams(location.search).has('editar'), REL = 'https://github.com/DosaAKA2A/Naviris/releases/latest', quieto = matchMedia('(prefers-reduced-motion:reduce)').matches, chico = innerWidth <= 820;
const TEMAS = [['mono', 'Naviris'], ['rojo', 'Rojo carbón'], ['azul', 'Azul carbón'], ['rosanegro', 'Rosa carbón'], ['oscuro', 'Nature'], ['claro', 'Claro'], ['rosa', 'Rosa']];
const $$ = (s, r = document) => [...r.querySelectorAll(s)], $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const enlace = u => /^(https?:\/\/|mailto:|#|\.?\/)/i.test(String(u || '').trim()) ? String(u).trim() : '#';
const lee = (o, r) => r.split('.').reduce((a, k) => a == null ? a : a[k], o), n = (v, d) => Number.isFinite(+v) && v !== '' && v != null ? +v : d, lim = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
let C, limpia = [], rels = null;
const ico = k => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[k] || ''}</svg>`;
const DS = 'M138 0H226A138 138 0 0 1 364 138V226A138 138 0 0 1 226 364H138A138 138 0 0 1 0 226V138A138 138 0 0 1 138 0ZM47.83 204.8L159.2 316.17A111 111 0 0 0 316.17 159.2L204.8 47.83A111 111 0 0 0 47.83 204.8Z';
const sim = `<svg class="sim" viewBox="0 0 364 364" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${DS}"/></svg>`, firma = `<span class="firma0">${sim}NAVIRIS</span>`;

const estilo = m => { const f = [n(m.gris ? 1 : 0, 0) && 'grayscale(1)', n(m.oscuro, 0) && `brightness(${1 - m.oscuro / 100})`, n(m.blur, 0) && `blur(${n(m.blur, 0)}px)`].filter(Boolean).join(' '); return `--x:${n(m.x, 50)}%;--y:${n(m.y, 50)}%;--z:${n(m.zoom, 100) / 100};--f:${f || 'none'}`; };
const PEQ = /^(img\/(curva|(haz|tema)-(mono|rojo|azul|rosanegro|oscuro|claro|rosa)|c-(alba|alba-inv|pliegue|orbita|foco|foco-inv|papel|alza|ondas|paginas|nieve|fondo|cielo|alba2|hielo|dos|humo)|video-nubes)|pant\/(inicio-ancho|inicio-alto|mapa)|portatil\/(blanco|clara))\.webp$/;
// Las rutas de las imágenes cuelgan de la carpeta de este archivo: la página puede estar en otro sitio (naviris.site la sirve desde la raíz).
const BASE = document.currentScript?.src ? new URL('.', document.currentScript.src).href : '';
// Lo último publicado desde el panel y las imágenes subidas en él (m/…), que ya vienen con su versión para móvil
const NUBE = 'https://naviris-web.studio-iris2026.workers.dev/';
const img = u => { const k = chico && (PEQ.test(u) || /^m\/.+\.webp$/.test(u)) ? u.replace(/\.webp$/, '-m.webp') : u; return window.IMAGENES?.[k] || window.IMAGENES?.[u] || (/^m\//.test(k) ? NUBE + k : /^(https?:|data:|blob:)/.test(k) ? k : BASE + k); };
const dentro = m => !m.src ? '' : /\.(mp4|webm)$/i.test(m.src) ? `<video src="${esc(img(m.src))}" autoplay muted loop playsinline></video>` : `<img src="${esc(img(m.src))}" alt="" decoding="async">`;
const medio = r => { const m = lee(C, r) || {}; return `<div class="m" data-img="${r}" data-src="${esc(m.src)}" style="${estilo(m)}">${dentro(m)}</div>`; };
const tx = (t, r, c = '', x = '') => { const v = lee(C, r); return v || EDITA ? `<${t} class="${c}" data-txt="${r}" ${x}>${esc(v)}</${t}>` : ''; };
const pie = () => `<footer>${tx('span', 'ajustes.pie')}${tx('span', 'ajustes.creditos')}<a href="https://naviris.site/terminos.html">Términos</a><a href="https://github.com/DosaAKA2A/Naviris">GitHub</a></footer>`;
// Si las descargas están ocultas, los botones que llevan a ellas bajan el archivo
const boton = (r, k, baja, c = '') => { const t = lee(C, `${r}.boton${k}`), h = enlace(lee(C, `${r}.enlace${k}`)), ya = h === REL || (h === '#descargar' && C.descargar?.visible === false); return t ? `<a class="bt ${c}" href="${esc(ya ? RAIZ + FIJO[baja] : h)}" data-txt="${r}.boton${k}"${ya ? ` data-baja="${baja}"` : ''}>${esc(t)}</a>` : ''; };
const INI = { ancho: [1920, 1080, 674.75, 210.5], alto: [3200, 2000, 1225, 548.8, 16.1] };
const ventana = (k, r) => { const [w, h, x, y, t = 15] = INI[k]; return `<div class="vent" style="aspect-ratio:${w}/${h}" role="img" aria-label="Pantalla de inicio de Naviris con sus widgets"><div class="tapete">${medio(r)}</div><img class="ini" src="${img(`pant/inicio-${k}.webp`)}" alt="" decoding="async"><span class="esb" style="left:${x / w * 100}%;top:${y / h * 100}%;font-size:${t * 100 / w}cqw"></span></div>`; };
const foto = (k, c = '', w = 0, h = 0) => `<img class="p ${c}" src="${img(`pant/${k}.webp`)}" alt="" loading="lazy" decoding="async">`;
const panel = (k, c) => `<div class="p pn ${c}" aria-hidden="true" style="aspect-ratio:${PANEL[k].w}/${PANEL[k].h}"><div class="panel" data-w="${PANEL[k].w}" style="width:${PANEL[k].w}px;height:${PANEL[k].h}px">${PANEL[k].html}</div></div>`;
const palabras = t => { let i = 0; return (String(t || '').match(/[^.!?]+[.!?]*\s*/g) || []).map(o => `<span class="ln">${o.trim().split(/\s+/).map(p => `<span class="pa" style="--i:${i++}">${esc(p)}</span>`).join(' ')}</span>`).join(' '); };
const T = i => `tablero.lista.${i}`, F = i => `funciones.lista.${i}`;
const bl = (i, c, d) => `<article class="bl ${c}">${medio(F(i) + '.fondo')}<div class="tx">${tx('h3', F(i) + '.titulo')}${tx('p', F(i) + '.texto')}</div>${d}</article>`;
const LUZ = k => chico ? `<div class="luz fija ${k}" aria-hidden="true"><img src="${img(`img/luz-${k}.webp`)}" alt=""${k === 'eclipse' ? ' loading="lazy"' : ''}></div>` : '<canvas class="luz" aria-hidden="true"></canvas>';
const peli = (q, c) => `<div class="p vi ${c}" aria-hidden="true">${medio('funciones.video')}${quien(q, 'span')}<em>${ico('play')}</em><u><b></b></u></div>`;
// la ruta de la VPN sobre el mapa: puntos en % (los da modelo-3d/mapa-vpn-web.py)
const RUTA = chico ? { a: [1200, 718], p: [[10.52, 47.06], [18.62, 34.27], [27.59, 17.89], [92.07, 51.48]] } : { a: [2400, 1096], p: [[28.8, 45.17], [34.26, 33.81], [40.31, 19.26], [83.8, 49.09]] };
const mapa = () => { const [W, H] = RUTA.a, P = RUTA.p.map(([x, y]) => [x * W / 100, y * H / 100]), arco = (a, b, k) => { const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; return `M${a}Q${mx + (b[1] - a[1]) * k} ${my - (b[0] - a[0]) * k} ${b}`; };
  return `<div class="p mapa" style="aspect-ratio:${W}/${H}" aria-hidden="true"><img src="${img('pant/mapa.webp')}" alt="" loading="lazy" decoding="async"><svg viewBox="0 0 ${W} ${H}">${[.3, .3, .24].map((k, i) => `<path pathLength="1" style="--j:${i}" d="${arco(P[i], P[i + 1], k)}"/>`).join('')}</svg>${[['Tú', 'Tu ordenador'], ['Alemania', 'Primer salto'], ['Finlandia', 'Segundo salto'], ['Japón', 'Lo que ve la web']].map(([a, b], i) => `<i class="nod n${i}" style="--j:${i};left:${RUTA.p[i][0]}%;top:${RUTA.p[i][1]}%"><span><b>${a}</b>${b}</span></i>`).join('')}</div>`; };
// el panel nuevo de Watch Party: fotos y nombres salen de funciones.caras
const cara = i => `<i class="av">${medio(`funciones.caras.${i}.foto`)}</i>`, quien = (i, t) => tx(t, `funciones.caras.${i}.nombre`), charla = k => `funciones.chat.${k}`;
// Los mensajes de la sala (funciones.chat): el que se deja vacío no sale
const dice = (i, k) => { const t = tx('div', charla(k)); return t && `<div class="ms">${cara(i)}<span>${quien(i, 'b')}${t}</span></div>`; }, mio = k => { const t = tx('span', charla(k)); return t && `<div class="ms yo">${t}</div>`; };
const OJO = '<svg class="i" viewBox="0 0 16 16" fill="none"><path fill-rule="evenodd" clip-rule="evenodd" d="M0 8L3.07945 4.30466C4.29638 2.84434 6.09909 2 8 2C9.90091 2 11.7036 2.84434 12.9206 4.30466L16 8L12.9206 11.6953C11.7036 13.1557 9.90091 14 8 14C6.09909 14 4.29638 13.1557 3.07945 11.6953L0 8ZM8 11C9.65685 11 11 9.65685 11 8C11 6.34315 9.65685 5 8 5C6.34315 5 5 6.34315 5 8C5 9.65685 6.34315 11 8 11Z" fill="currentColor"/></svg>';
const sitios = () => `<ul class="p sit" aria-label="Funciona en">${SITIOS.map(([n, c, d]) => `<li><i><svg viewBox="${c}" fill="currentColor" aria-hidden="true">${d}</svg></i>${n}</li>`).join('')}</ul>`;
const sala = () => `<div class="p pn p1" style="aspect-ratio:400/700"><div class="panel" data-w="400" style="width:400px;height:700px"><div class="wq"><div class="mar"><i class="re2 x">${ico('x-mark')}</i><div class="az"><span class="nom">${OJO}Watch Party</span><div><b class="cdg">KQ47ZM</b><span class="cop">${ico('copy')}Copiar</span></div></div></div>
  <div class="gen">${['Anfitrión', 'Invitado', 'Invitado'].map((r, i) => `<div>${cara(i)}${quien(i, 'b')}${r}</div>`).join('')}<div><i class="re2">${ico('plus')}</i><b>Invitar</b></div></div><div class="ops"><span>Play y pausa<b>Todos</b></span><span class="si">Cambiar video<b>Solo tú</b></span><em>Salir</em></div>
  <div class="cha">${dice(2, 0)}${mio(1)}${dice(1, 2)}${mio(3)}</div><div class="esr">Escribe a la sala<i class="re2 bla">${ico('send')}</i></div></div></div></div>`;
// AutoClaim, «dos asientos»: cada canal es una cara en su sitio. Son las mismas caras de la sala (funciones.caras)
const tra = d => `<svg viewBox="0 0 24 24">${d}</svg>`, PUNTA = tra('<path d="m6 9 6 6 6-6"/>'), AROS = '<path pathLength="100" d="M74 144A70 70 0 0 1 74 4"/><path pathLength="100" d="M74 144A70 70 0 0 0 74 4"/>';
const VIENDO = tra('<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>') + 'Viéndolo', DEFONDO = tra('<path d="M20.98 12.49a9 9 0 1 1-9.47-9.47c.4-.02.62.46.4.8a6 6 0 0 0 8.27 8.27c.34-.21.82 0 .8.4"/>') + 'De fondo';
const asiento = (c, i, canal, modo, lleva) => `<div class="fi ${c}"><div class="pl"><u></u><svg viewBox="0 0 148 148"><defs><linearGradient id="ac-${c}" gradientUnits="userSpaceOnUse" x1="20" y1="128" x2="128" y2="20"><stop stop-color="#1226e6"/><stop offset=".55" stop-color="#3f74ff"/><stop offset="1" stop-color="#7ba3ff"/></linearGradient></defs><g>${AROS}</g><g class="luz" stroke="url(#ac-${c})">${AROS}</g></svg></div>${cara(i)}<div class="pil"><span class="est">${modo}${PUNTA}</span><span class="nue">+1 cofre</span></div><div class="di"><b>${canal}</b><div>${lleva}</div></div></div>`;
const reclama = () => `<div class="p pn p1" aria-hidden="true" style="aspect-ratio:320/290"><div class="panel" data-w="320" style="width:320px;height:290px"><div class="acp dos"><div class="cb"><b>AutoClaim</b><span><em>20</em>cofres y 3 drops${PUNTA}</span><i>${tra('<path d="M18 6 6 18M6 6l12 12"/>')}</i></div>${asiento('fn', 2, 'nora_juega', VIENDO, '<em>9</em>cofres<em>1</em>drop')}${asiento('fl', 1, 'leoenvivo', DEFONDO, '<em>3</em>cofres')}<small>Puntos en los dos, drops en uno a la vez</small></div></div></div>`;
const TAM = ['columns-2', 'pip', 'layers', 'musical-note', 'link', 'shield-half', 'trash', 'fingerprint', 'scan-search', 'languages', 'key', 'cloud'];
const linea = (d, k, c = 'gu') => `<path pathLength="1" class="${c}" style="--j:${k}" d="${d}"/>`;

// Descargas: el archivo directo, sin pasar por GitHub. Lo de aquí es lo último publicado al escribirlo; al abrir la web se pone al día solo.
const RAIZ = 'https://github.com/DosaAKA2A/Naviris/releases/download/', FIJO = { exe: 'v3.0.1/Naviris-Setup-3.0.1.exe', dev: 'v3.0.2-dev.17/Naviris-Setup-3.0.2-dev.17.exe', apk: 'v3.0.1/Naviris-4.1.1.apk' }, VER = { exe: '3.0.1 · 101 MB', dev: '3.0.2-dev.17 · 102 MB', apk: '4.1.1 · 18 MB' };
const baja = (k, r) => `<a class="bt" href="${RAIZ + FIJO[k]}" data-baja="${k}" data-txt="${r}">${esc(lee(C, r))}</a>`;
const LOGO = { win: '<svg class="so" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M0 0h11.377v11.372H0Zm12.623 0H24v11.372H12.623ZM0 12.623h11.377V24H0Zm12.623 0H24V24H12.623"/></svg>', apk: '<svg class="so" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.44 5.559q-1.015 1.748-2.028 3.498q-.055-.023-.111-.043a12.1 12.1 0 0 0-8.68.033C7.537 8.897 5.868 6.026 5.6 5.56a1 1 0 0 0-.141-.19a1.104 1.104 0 0 0-1.768 1.298c1.947 3.37-.096-.216 1.948 3.36c.017.03-.495.263-1.393 1.017C2.9 12.176.452 14.772 0 18.99h24a11.7 11.7 0 0 0-.746-3.068a12.1 12.1 0 0 0-2.74-4.184a12 12 0 0 0-2.131-1.687c.66-1.122 1.312-2.256 1.965-3.385a1.11 1.11 0 0 0-.008-1.12a1.1 1.1 0 0 0-.852-.532c-.522-.054-.939.313-1.049.545m-.04 8.46c.395.593.324 1.331-.156 1.65c-.48.32-1.188.1-1.582-.493s-.324-1.33.156-1.65c.473-.316 1.182-.11 1.582.494m-11.193-.492c.48.32.55 1.058.156 1.65c-.394.593-1.103.815-1.584.495c-.48-.32-.55-1.058-.156-1.65c.4-.603 1.109-.811 1.584-.495"/></svg>', usb: '<svg class="so" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="7" r="1"/><circle cx="4" cy="20" r="1"/><path d="M4.7 19.300L19 5m2-2l-3 1l2 2ZM9.260 7.680L5 12l2 5m3-3l5 2l3.500-3.500M18 12l1-1l1 1l-1 1Z"/></svg>' };
const S = {
  portada: () => `<section class="por" data-sec="portada"><div class="fijo">${C.portada.fondo?.src ? medio('portada.fondo') : LUZ('horizonte')}<div class="pal" aria-hidden="true">${[...'NAVIRIS'].map((l, i) => `<span style="--n:${i}">${l}</span>`).join('')}</div>
    ${ventana('ancho', 'portada.inicio')}<div class="pie">${tx('h1', 'portada.titular')}<div>${tx('p', 'portada.texto')}${boton('portada', 1, 'exe')}</div></div></div></section>`,
  frase: () => `<section class="fra" data-sec="frase">${medio('frase.fondo')}<h2 data-txt="frase.texto">${palabras(C.frase.texto)}</h2><div class="fila" aria-hidden="true">${['clima', 'tareas', 'musica', 'cal', 'medidores', 'auth'].map((k, i) => foto('w-' + k, 'f' + i)).join('')}</div></section>`,
  tablero: () => `<section class="tab" data-sec="tablero">${tx('h2', 'tablero.titular', 'apa')}<div class="bento">
    <div class="ca c0" style="--i:0">${medio(T(0) + '.fondo')}<svg viewBox="-150 -150 664 664" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${['M-400 0H800', 'M-400 364H800', 'M0 -400V800', 'M364 -400V800', 'M-400 182H800', 'M182 -400V800', 'M-300 -143L700 857', 'M-300 -457L857 700', 'M0 138a138 138 0 1 0 276 0a138 138 0 1 0 -276 0', 'M88 226a138 138 0 1 0 276 0a138 138 0 1 0 -276 0', 'M15 126.500a111 111 0 1 0 222 0a111 111 0 1 0 -222 0', 'M126.500 237.500a111 111 0 1 0 222 0a111 111 0 1 0 -222 0'].map((d, k) => linea(d, k)).join('')}<path class="re" fill-rule="evenodd" d="${DS}"/>${linea(DS, 0, 'tr')}</svg>${tx('p', T(0) + '.t')}</div>
    <div class="ca c2" style="--i:1">${medio(T(2) + '.fondo')}${foto('w-auth')}${tx('p', T(2) + '.t')}</div>
    <div class="ca c4" style="--i:2">${medio(T(4) + '.fondo')}${foto('w-cal')}${tx('p', T(4) + '.t')}</div>
    <div class="ca c3" style="--i:3">${medio(T(3) + '.fondo')}${tx('b', T(3) + '.n')}<div class="reg" aria-hidden="true"></div>${tx('p', T(3) + '.t')}</div>
    <div class="ca c5" style="--i:4">${medio(T(5) + '.fondo')}${tx('b', T(5) + '.n')}${tx('p', T(5) + '.t')}</div>
    <div class="ca c1" style="--i:5">${medio(T(1) + '.fondo')}${foto('w-musica')}${tx('p', T(1) + '.t')}</div>
    <div class="ca c6" style="--i:6">${medio(T(6) + '.fondo')}${foto('w-dock')}${tx('p', T(6) + '.t')}</div></div></section>`,
  funciones: () => { const G = i => tx('h2', `funciones.grupos.${i}`, 'apa'), L = C.funciones.tambien || []; return `<section class="fun" id="funciones" data-sec="funciones">
    ${G(0)}<div class="den">
      ${bl(2, 'wp cl', sitios() + peli(0, 'v1') + peli(1, 'v2') + sala())}
      ${bl(0, 'rat', foto('rat', 'p1') + panel('dl', 'p2'))}
      ${bl(1, 'loot cl', reclama())}
      ${bl(3, 'son', foto('w-musica', 'v1') + foto('sonido', 'p1'))}</div>
    ${G(1)}<div class="den">
      ${bl(4, 'vpn', mapa())}
      ${bl(5, 'cla', foto('claves', 'p1') + foto('visa', 'p2'))}
      ${bl(6, 'esp cl', panel('esp', 'p1'))}
      ${bl(7, 'ads', panel('escudo', 'p1'))}</div>
    ${G(2)}<div class="den">
      ${bl(8, 'ctk cl', foto('paleta', 'p1'))}
      ${bl(9, 'apa2', foto('aparatos', 'p1'))}
      ${bl(10, 'lec', foto('lector', 'p1'))}
      ${bl(11, 'per', foto('perf', 'p1'))}
      ${bl(12, 'tra cl', foto('trad', 'p1'))}</div>
    ${L.length ? `<div class="tam"><div class="cin">${[0, 1].map(k => `<div${k ? ' aria-hidden="true"' : ''}>${L.map((t, i) => `<span>${ico(TAM[i % TAM.length])}<i${k ? '' : ` data-txt="funciones.tambien.${i}"`}>${esc(t)}</i></span>`).join('')}</div>`).join('')}</div></div>` : ''}</section>`; },
  temas: () => `<section class="tem" id="temas" data-sec="temas"><div class="cab">${tx('h2', 'temas.titular', 'apa')}${tx('p', 'temas.texto', 'apa')}</div><div class="tiras">${TEMAS.map(([k, q], i) => `<div class="ti${/^(claro|rosa)$/.test(k) ? ' cl' : ''}${i ? '' : ' on'}" style="--i:${i};--f:url(${esc(img(lee(C, `temas.fondos.${i}.src`) || `img/haz-${k}.webp`))})">${medio(`temas.fondos.${i}`)}<img src="${img(`img/tema-${k}.webp`)}" alt="Naviris con el tema ${q}" decoding="async"><span>${q}</span></div>`).join('')}</div></section>`,
  escena: () => { const e = C.escena.foto === 'clara' ? 'clara' : 'azul'; return `<section class="lap ${e}" data-sec="escena"><div class="plano">${ventana(e === 'azul' ? 'alto' : 'ancho', 'escena.inicio')}<img class="foto" src="${img(`portatil/${e === 'azul' ? 'blanco' : e}.webp`)}" alt="" decoding="async"></div><div class="dosc">${tx('h2', 'escena.titular')}${tx('p', 'escena.texto')}</div></section>`; },
  movil: () => `<section class="mov" id="android" data-sec="movil"><div class="lado">${medio('movil.fondo')}</div>${tx('h2', 'movil.titular')}<div class="esce"><div class="tel t1"><div class="pan">${medio('movil.captura')}</div></div><div class="tel t2"><div class="pan">${medio('movil.captura')}${medio('movil.captura2')}</div></div></div>${C.movil.notas.map((_, i) => tx('p', `movil.notas.${i}`, `nota nt${i}`, `style="--j:${i}"`)).join('')}<div class="bajo">${tx('p', 'movil.texto')}${boton('movil', 1, 'apk')}</div></section>`,
  cierre: () => `<section class="cie" data-sec="cierre">${C.cierre.fondo?.src ? medio('cierre.fondo') : LUZ('eclipse')}<div class="cen">${firma}</div><div class="pie">${tx('h2', 'cierre.titular', 'apa')}<div>${tx('p', 'cierre.texto')}<div class="bts0">${boton('cierre', 1, 'exe')}${boton('cierre', 2, 'apk', 'dos')}</div></div></div>${C.descargar?.visible === false ? pie() : ''}</section>`,
  descargar: () => `<section class="des" id="descargar" data-sec="descargar">${tx('h2', 'descargar.titular', 'apa')}<div class="dcg">
    <article class="ca dw" style="--i:0">${LOGO.win}${tx('h3', 'descargar.windows.n')}${tx('p', 'descargar.windows.t')}<small data-ver="exe">${VER.exe}</small>${baja('exe', 'descargar.windows.boton')}
      <div class="ddev">${tx('b', 'descargar.dev.n')}${tx('p', 'descargar.dev.t')}<small data-ver="dev">${VER.dev}</small>${baja('dev', 'descargar.dev.boton')}</div></article>
    <article class="ca da" style="--i:1">${LOGO.apk}${tx('h3', 'descargar.android.n')}${tx('p', 'descargar.android.t')}<small data-ver="apk">${VER.apk}</small>${baja('apk', 'descargar.android.boton')}</article>
    <article class="ca dp" style="--i:2">${LOGO.usb}${tx('h3', 'descargar.portable.n')}${tx('p', 'descargar.portable.t')}${tx('em', 'descargar.portable.pronto')}</article></div>${pie()}</section>`,
};

function pinta(c, ed) {
  C = c; limpia.forEach(f => f()); limpia = []; document.body.className = ed ? 'quieto' : ''; document.title = C.ajustes.titulo;
  const ve = k => C[k]?.visible !== false, web = document.getElementById('web');
  web.innerHTML = `<nav><a href="#">${firma}</a>${[['funciones', 'Funciones', 'funciones'], ['temas', 'Temas', 'temas'], ['movil', 'Android', 'android'], ['descargar', 'Descargar', 'descargar']].filter(([k]) => ve(k)).map(([, t, h]) => `<a class="lk" href="#${h}">${t}</a>`).join('')}</nav><main>` + Object.keys(S).filter(ve).map(k => S[k]()).join('') + '</main>';
  const mira = (es, f, o) => { const io = new IntersectionObserver(l => l.forEach(f), o); es.forEach(e => e && io.observe(e)); limpia.push(() => io.disconnect()); }, talla = (es, f) => { const ro = new ResizeObserver(f); es.forEach(e => e && ro.observe(e)); limpia.push(() => ro.disconnect()); };

  mira($$('.vent'), e => { e.target.classList.toggle('visto', e.isIntersecting); despierta(); });
  mira($$('.ca,.bl'), e => (e.isIntersecting || e.boundingClientRect.top < 0) && e.target.classList.add('on'), { threshold: .12 });
  mira([...new Set($$('.apa').map(e => e.parentElement))], e => { if (e.isIntersecting || e.boundingClientRect.top < 0) $$(':scope>.apa', e.target).forEach(x => x.classList.add('on')); }, { rootMargin: '0px 0px -12% 0px' });
  mira($$('.bl,.mov,.tam,.cie'), e => { e.target.classList.toggle('viva', e.isIntersecting); despierta(); }, { threshold: .15 });
  // luz
  const lp = $('.por canvas.luz'), lc = $('.cie canvas.luz'), L1 = lp && Luz.crea(lp, false), L2 = lc && Luz.crea(lc, true); limpia.push(() => { L1?.quita(); L2?.quita(); });
  // paneles vivos: a la medida de su casilla
  talla($$('.pn'), l => l.forEach(e => { const q = e.target.firstElementChild; q.style.zoom = (e.target.clientWidth / q.dataset.w).toFixed(4); e.target.style.borderRadius = (parseFloat(getComputedStyle(q.firstElementChild).borderTopLeftRadius) || 14) * e.target.clientWidth / q.dataset.w + 'px'; }));
  // portátil o monitor: Naviris en vivo detrás de la foto, en las cuatro esquinas de la pantalla
  const lap = $('.lap'); if (lap) { const pl = $('.plano', lap), lv = $('.vent', lap), PQ = ESQUINAS[lap.classList.contains('clara') ? 'clara' : 'azul']; talla([pl], () => { const W = pl.clientWidth, H = W * 9 / 16, [x0, y0, x1, y1, x2, y2, x3, y3] = PQ.map((v, k) => v * (k % 2 ? H : W)), w = lv.offsetWidth, h = lv.offsetHeight, a1 = x1 - x2, a2 = x3 - x2, b1 = y1 - y2, b2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, d = a1 * b2 - a2 * b1, g = (sx * b2 - a2 * sy) / d, q = (a1 * sy - sx * b1) / d; lv.style.transform = `matrix3d(${[(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + q * x3) / h, (y3 - y0 + q * y3) / h, 0, q / h, 0, 0, 1, 0, x0, y0, 0, 1].join()})`; }); }

  /* ---- escenas vivas: solo corren las que se ven, a 20 pasos por segundo ---- */
  const q1 = s => $('.fun ' + s), pon = (e, s) => { if (e && e.textContent !== s) e.textContent = s; }, barra = q1('.h-dl-bar>*'), sub = q1('.h-dl-sub'), esc0 = q1('.h-adblock-count'), vis = $$('.bl.wp .vi u b'), men = $$('.bl.wp .ms'), wp = $('.bl.wp'), acp = $('.acp'), fis = $$('.acp .fi'), acu = { t: 0, v: 0 };
  const sube = (e, x) => { if (e && e.textContent !== String(x)) { e.textContent = x; if (!quieto) e.animate([{ opacity: 0, transform: 'translateY(7px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.22,1,.36,1)' }); } };
  const ESC = {
    rat(t) { const p = lim((t - 1.4) / 5), q = p * p * (3 - 2 * p); if (barra) barra.style.transform = `scaleX(${q.toFixed(4)})`; pon(sub, p >= 1 ? 'Completado · 323.7 MB · clic para abrir' : Math.round(q * 100) + '% · ' + (q * 323.7).toFixed(1) + ' MB / 323.7 MB'); return 10; },
    wp(t) { const an = (t > 1 && t < 5) || t > 7; if (wp.classList.contains('anda') !== an) wp.classList.toggle('anda', an); const p = .12 + .06 * (lim(t - 1, 0, 4) + lim(t - 7, 0, 5)); vis.forEach(u => u.style.transform = `scaleX(${p.toFixed(4)})`); if (!EDITA) men.forEach((m, k) => { const o = t > [.3, 1.1, 2.6, 5.1][k] ? '1' : '0'; if (m.style.opacity !== o) m.style.opacity = o; }); return 12; },
    // un canal, llega el segundo y el primero le hace sitio; luego cae un cofre en cada uno. La cuenta sigue subiendo de vuelta en vuelta
    loot(t) { if (t < acu.t) acu.v++; acu.t = t; acp.classList.toggle('dos', t > 1.4); const cae = [t > 3.4, t > 6];
      fis.forEach((f, i) => { const mas = cae[i] && t < [5.3, 7.9][i]; if (f.classList.contains('mas') !== mas) { f.classList.toggle('mas', mas); if (mas && !quieto) { $('u', f).animate([{ transform: 'scale(1)', opacity: .65 }, { transform: 'scale(1.13)', opacity: 0 }], { duration: 760, easing: 'cubic-bezier(.2,.7,.3,1)' }); $('.av', f).animate([{ scale: 1 }, { scale: 1.06 }, { scale: 1 }], { duration: 420, easing: 'ease-out' }); } } sube($('.di em', f), [9, 3][i] + acu.v + cae[i]); });
      sube($('.cb em', acp), 20 + 2 * acu.v + cae[0] + cae[1]); return 11; },
    ads(t) { const p = lim((t - .4) / 4), q = p * (2 - p); pon(esc0, Math.round(q * 60) + ' peticiones bloqueadas'); return 9; },
  };
  const ls = Object.keys(ESC).map(k => ({ e: $('.bl.' + k), k, t: 0 })).filter(o => o.e);
  // temas: avanzan solos
  const tis = $$('.ti'), cj = $('.tiras'); let tA = 0, tT = 0, enT = false; if (cj) mira([cj], e => { enT = e.isIntersecting; despierta(); }, { threshold: .3 });

  // Un solo reloj: se para en cuanto no hay nada que mover en pantalla.
  let vivo = true, corre = 0, ant = 0, seg = 0, ult = 0, uy = -1, uh = 0; limpia.push(() => { vivo = false; removeEventListener('scroll', despierta); });
  const por = $('.por'), nav = $('nav'), vnt = $$('.vent'), FR = ['películas para esta noche', 'receta de ramen', 'vuelos a Tokio'];
  function despierta() { clearTimeout(ant); if (!corre && vivo) corre = requestAnimationFrame(paso); }
  function paso(ahora) {
    corre = 0; if (!vivo) return; const y = scrollY, vh = innerHeight, mueve = y !== uy;
    if (mueve) {
      if (Math.abs(y - uh) > 6) { nav.classList.toggle('baja', y > uh && y > 200); uh = y; nav.classList.toggle('barra', y > vh * .5); }
      if (por && y < por.offsetHeight + 50) { const p = lim(y / (por.offsetHeight - vh)); por.style.setProperty('--p', p.toFixed(4)); L1?.p(p); } uy = y;
    }
    const act = ls.filter(o => o.e.classList.contains('viva')), vv = vnt.filter(e => e.classList.contains('visto'));
    if (ahora - ult > 48) {
      const dt = lim((ahora - ult) / 1000, 0, .1); ult = ahora; seg += dt;
      act.forEach(o => { if (quieto) { if (!o.h) { o.h = 1; ESC[o.k](o.k === 'wp' ? 9 : 8); } return; } o.t += dt; if (o.t > ESC[o.k](o.t)) o.t = 0; });
      if (enT && !quieto) { tT += dt; if (tT > 3.7) { tT = 0; pasaTema(); } }
      if (vv.length) { const q = seg % 15, f = FR[Math.floor(q / 5)], w = q % 5, s = quieto ? 'Buscar en Google' : f.slice(0, Math.round(f.length * Math.min(1, w / 1.6) * (w > 4.4 ? Math.max(0, (5 - w) / .6) : 1))); vv.forEach(e => pon(e.lastElementChild, s)); }
    }
    if (mueve) despierta(); else if (!quieto && !document.hidden && (act.length || enT || vv.length)) ant = setTimeout(despierta, 50);
  }
  const pasaTema = () => { tA = (tA + 1) % tis.length; tis.forEach((e, i) => { e.classList.toggle('on', i === tA); e.classList.toggle('der', i > tA); }); };
  tis.forEach((e, i) => e.classList.toggle('der', i > 0));
  addEventListener('scroll', despierta, { passive: true }); document.addEventListener('visibilitychange', despierta); limpia.push(() => document.removeEventListener('visibilitychange', despierta)); despierta(); versiones();
}
function cambia(c, r) {
  C = c; const v = lee(C, r);
  $$(`[data-txt="${r}"]`).forEach(e => { if (e.isContentEditable) return; if (r === 'frase.texto') e.innerHTML = palabras(v); else e.textContent = v; });
  $$(`[data-img="${r}"]`).forEach(e => { e.style.cssText = estilo(v); if (e.dataset.src !== (v.src || '')) { e.dataset.src = v.src || ''; e.innerHTML = dentro(v); } });
}
/* Los botones de descarga, a lo último publicado en GitHub */
function versiones() {
  const est = rels?.find(r => !r.prerelease && !r.draft), dev = rels?.find(r => r.prerelease && !r.draft), re = { exe: /setup.*\.exe$/i, dev: /setup.*\.exe$/i, apk: /\.apk$/i };
  for (const [k, rel] of [['exe', est], ['dev', dev], ['apk', est]]) {
    const a = rel?.assets?.filter(a => re[k].test(a.name)).pop(); if (!a) continue;
    $$(`[data-baja=${k}]`).forEach(e => e.href = a.browser_download_url);
    $$(`[data-ver=${k}]`).forEach(e => e.textContent = `${(a.name.match(/\d+\.\d+\.\d+(-dev\.\d+)?/) || [''])[0]} · ${Math.round(a.size / 1e6)} MB`);
  }
  if (est && dev && dev.published_at < est.published_at) $$('.ddev').forEach(e => e.hidden = true);   // una Dev más vieja que la estable no se ofrece
}
// La forma la pone la web: si trae alguna parte nueva que un contenido publicado antes no tenía, o viene algo que no es lo que toca, vale lo de serie
const completa = (base, x) => { if (base == null) return x; if (x == null || typeof x !== typeof base || Array.isArray(x) !== Array.isArray(base)) return base; if (Array.isArray(base)) return base.map((b, i) => completa(b, x[i])); if (typeof base !== 'object') return x; const o = { ...x }; for (const k in base) o[k] = completa(base[k], x[k]); return o; };
/* La página lleva dentro el contenido del día que se subió (CONTENIDO y su número, CONTENIDO_REV). Si desde el panel se ha publicado algo
   después, se pone eso. Se espera un instante para no cambiarlo a la vista; si tarda más, se guarda para la próxima, y si el servicio no
   contesta, la web sale igual. Sin CONTENIDO_REV (en local) no se pregunta nada. */
async function arranca() {
  const base = window.CONTENIDO, mia = window.CONTENIDO_REV || 0, pide = +new URLSearchParams(location.search).get('rev') || 0; let ult = null;
  if (EDITA || !mia) return pinta(base, EDITA);
  try { ult = JSON.parse(localStorage.getItem('naviris.web')); } catch { /* sin sitio donde guardar */ } if (!(ult?.rev > mia && ult.c)) ult = null;
  const dibuja = () => { try { if (ult) return pinta(completa(base, ult.c), false); } catch (e) { console.error(e); } pinta(base, false); };
  const llega = fetch(`${NUBE}contenido${pide ? '?rev=' + pide : ''}`, { signal: AbortSignal.timeout?.(8000) }).then(r => r.ok ? r.json() : null).then(d => {
    if (!(d?.rev > (ult?.rev || mia)) || !d.c) return false; ult = d; try { localStorage.setItem('naviris.web', JSON.stringify(d)); } catch { /* sin sitio */ } return true;
  }).catch(() => false), espera = pide > (ult?.rev || mia) ? 4000 : ult ? 0 : 300;
  const nuevo = espera && await Promise.race([llega, new Promise(ok => setTimeout(ok, espera, false))]);
  dibuja(); if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
  if (!nuevo) llega.then(si => { if (si && scrollY < innerHeight / 2) dibuja(); });
}
window.Naviris = { pinta, cambia };
if (window.CONTENIDO) arranca();
if (!EDITA) fetch('https://api.github.com/repos/DosaAKA2A/Naviris/releases?per_page=30').then(r => r.ok ? r.json() : null).then(l => { rels = l; versiones(); }).catch(() => {});
})();
