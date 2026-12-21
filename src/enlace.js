/* ===== ENLACE: los aparatos de una cuenta, unidos en vivo (2026-12-21) =====
   El móvil y los ordenadores de la misma cuenta Naviris se ven entre ellos:
   pestañas abiertas, enviar enlaces, texto y archivos, mando a distancia de lo
   que suena y seguir un video en otro aparato. El protocolo está en
   sync/enlace/PROTOCOLO.md y el servidor al lado.

   La clave de grupo se crea aquí, al enseñar el primer QR, y solo pasa a otro
   aparato por ese QR: el servidor reparte mensajes que no puede leer.

   Hasta que se vincula un aparato no se conecta a ningún sitio. Vive en el
   proceso principal: una sola conexión aunque haya varias ventanas.

   Sin Electron: lo que toca el sistema entra por `op`, y así se prueba en
   test/enlace.test.js con aparatos de mentira. */
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SERVIDOR = 'https://naviris-enlace.studio-iris2026.workers.dev';
const ESPERAS = [1000, 2000, 5000, 10000, 30000, 60000];
const PING_MS = 30000, SIN_PONG_MS = 75000;
const ESTADO_MS = 2000;          // el estado se manda como mucho cada 2 s
const TROZO = 256 * 1024, VENTANA = 6;
const MAX_ARCHIVO = 100 * 1024 * 1024, MAX_TEXTO = 20000, MAX_PESTANAS = 100;
const ORDEN_VIVE_MS = 60000, ARCHIVO_PARADO_MS = 60000;
const RECIBIDOS = 30;

/* ---------- Funciones sueltas ---------- */
const nuevoId = () => crypto.randomBytes(16).toString('hex');
const esWeb = (u) => { try { return typeof u === 'string' && u.length < 8000 && /^https?:$/.test(new URL(u).protocol); } catch { return false; } };
const corto = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, n);
const num = (v, min, max) => (typeof v === 'number' && isFinite(v) ? Math.min(max, Math.max(min, v)) : null);
const aad = (de, t) => Buffer.from(`naviris-enlace:1|${de}|${t}`, 'utf8');

function cifra(clave, de, t, obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', clave, iv);
  c.setAAD(aad(de, t));
  return Buffer.concat([iv, c.update(JSON.stringify(obj), 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
}
// null si no se puede leer: otra clave, otro remitente o algo tocado por el camino
function descifra(clave, de, t, b64) {
  try {
    const b = Buffer.from(String(b64), 'base64');
    if (b.length < 29) return null;
    const d = crypto.createDecipheriv('aes-256-gcm', clave, b.subarray(0, 12), { authTagLength: 16 });
    d.setAAD(aad(de, t));
    d.setAuthTag(b.subarray(-16));
    const o = JSON.parse(d.update(b.subarray(12, -16), undefined, 'utf8') + d.final('utf8'));
    return o && typeof o === 'object' ? o : null;
  } catch { return null; }
}

const textoVinculo = (codigo, clave) => `naviris://vincular?c=${codigo}&k=${clave.toString('base64url')}`;
function leeVinculo(texto) {
  const m = String(texto || '').trim().match(/^naviris:\/\/vincular\/?\?c=([0-9a-f]{32})&k=([A-Za-z0-9_-]{43})$/);
  return m ? { codigo: m[1], clave: Buffer.from(m[2], 'base64url') } : null;
}

// Un nombre de archivo de fuera, sin rutas, sin caracteres que Windows no admite y sin nombres reservados.
function nombreLimpio(n) {
  let s = corto(String(n || '').split(/[\\/]/).pop(), 400).replace(/[<>:"|?*]/g, '_').replace(/[. ]+$/, '').replace(/^\.+/, '');
  const ext = (s.match(/\.[A-Za-z0-9]{1,10}$/) || [''])[0];
  s = s.slice(0, s.length - ext.length).slice(0, 120 - ext.length).trim();
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)) s = '_' + s;
  return (s || 'archivo') + ext;
}

const limpiaPestanas = (l) => (Array.isArray(l) ? l : []).filter((p) => p && esWeb(p.u)).slice(0, MAX_PESTANAS)
  .map((p) => ({ id: corto(p.id, 40), u: p.u, t: corto(p.t, 200) || p.u, act: !!p.act }));
function limpiaMedio(m) {
  if (!m || typeof m !== 'object') return null;
  return {
    id: corto(m.id, 40), tit: corto(m.tit, 200), sitio: corto(m.sitio, 100), u: esWeb(m.u) ? m.u : '',
    pos: num(m.pos, 0, 1e7) ?? 0, dur: num(m.dur, 0, 1e7) ?? 0, pausa: !!m.pausa, vol: num(m.vol, 0, 1) ?? 1, mudo: !!m.mudo
  };
}
const ORDENES = ['play', 'pausa', 'salta', 'ir', 'vol', 'mudo', 'activar', 'cerrar', 'abrir'];

/* ---------- La conexión ----------
   op: { lee(), guarda(datos), avisa(tipo, datos), nombre, version, tipo, carpeta(),
         nombreLibre(carpeta, nombre), WebSocket, fetch, servidor }
   lee/guarda llevan { id, clave (Buffer|null), control } y ya van cifrados por fuera. */
function creaEnlace(op) {
  const base = op.servidor || SERVIDOR;
  const WS = op.WebSocket || globalThis.WebSocket, pide = op.fetch || globalThis.fetch;
  let datos = op.lee() || {};
  if (!/^[0-9a-f]{32}$/.test(datos.id || '')) { datos = { id: nuevoId(), clave: null, control: true }; }
  let token = '', ws = null, dentro = false, intento = 0, relojVuelta = null, relojPing = null, ultimoPong = 0, desde = 0;
  let aparatos = new Map(), recibidos = [], vistos = [];
  let estado = { pestanas: [], medio: null }, relojEstado = null, ultimoEstado = 0, ultimaFirma = '';
  const envios = new Map(), llegadas = new Map();   // aid -> archivo que sale / que entra

  const guarda = () => op.guarda(datos);
  let pendienteAviso = false;
  function cambia() {
    if (pendienteAviso) return;   // varios cambios seguidos, un solo aviso a la interfaz
    pendienteAviso = true;
    setImmediate(() => { pendienteAviso = false; op.avisa('cambia', resumen()); });
  }
  function resumen() {
    return {
      vinculado: !!datos.clave, conectado: dentro, control: datos.control !== false, id: datos.id, nombre: op.nombre,
      aparatos: [...aparatos.values()].sort((a, b) => (b.online - a.online) || (b.visto - a.visto)),
      recibidos,
      archivos: [...envios.values(), ...llegadas.values()].map((a) => ({ aid: a.aid, nombre: a.nombre, tam: a.tam, hecho: a.hecho, entra: !!a.entra, con: a.con }))
    };
  }

  /* ---------- Conectar ---------- */
  function conecta() {
    clearTimeout(relojVuelta); relojVuelta = null;
    if (!token || !datos.clave || ws) return;
    let s;
    try { s = new WS(base.replace(/^http/, 'ws') + `/ws?d=${datos.id}&tipo=${op.tipo || 'pc'}`, ['naviris-enlace', 'tok.' + token]); }
    catch { vuelve(); return; }
    ws = s; desde = Date.now();
    s.onopen = () => {
      ultimoPong = Date.now();
      s.send(JSON.stringify({ t: 'hola', info: cifra(datos.clave, datos.id, 'info', { nombre: op.nombre, tipo: op.tipo || 'pc', version: op.version }) }));
      clearInterval(relojPing);
      relojPing = setInterval(() => {
        if (Date.now() - ultimoPong > SIN_PONG_MS) { cierra(s); return; }   // la red se cayó sin avisar (suspensión, cambio de wifi)
        try { s.send('ping'); } catch { /* se cierra solo */ }
      }, PING_MS);
    };
    s.onmessage = (e) => { if (s === ws) llega(e.data); };
    s.onclose = (e) => cierra(s, e && e.code);
    s.onerror = () => { /* detrás viene siempre onclose */ };
  }
  function cierra(s, codigo) {
    if (s !== ws) return;
    ws = null; dentro = false; clearInterval(relojPing); relojPing = null;
    try { s.onclose = null; s.close(); } catch { /* ya cerrado */ }
    for (const a of aparatos.values()) a.online = false;
    for (const a of [...envios.values(), ...llegadas.values()]) anula(a, 'Se cortó la conexión', false);
    if (codigo === 4001) { olvidaTodo(); op.avisa('quitado'); return; }
    cambia();
    if (codigo !== 4002) vuelve();
  }
  function vuelve() {
    if (!token || !datos.clave) return;
    if (Date.now() - desde > 60000) intento = 0;
    clearTimeout(relojVuelta);
    relojVuelta = setTimeout(conecta, ESPERAS[Math.min(intento++, ESPERAS.length - 1)]);
    relojVuelta.unref?.();
  }
  function corta() {
    const s = ws; ws = null; dentro = false;
    clearTimeout(relojVuelta); clearInterval(relojPing); clearTimeout(relojEstado); relojEstado = null;
    for (const a of [...envios.values(), ...llegadas.values()]) anula(a, 'Se cortó la conexión', false);
    if (s) { s.onclose = null; try { s.close(1000); } catch { /* ya cerrado */ } }
  }
  function olvidaTodo() {
    corta();
    datos = { ...datos, clave: null }; guarda();
    aparatos = new Map(); recibidos = []; vistos = []; ultimaFirma = '';
    cambia();
  }

  /* ---------- Lo que llega ---------- */
  function ficha(x) {
    const info = descifra(datos.clave, x.d, 'info', x.info);
    if (!info) return null;   // un aparato con otra clave: no se puede hablar con él
    const antes = aparatos.get(x.d) || { pestanas: [], medio: null, ts: 0 };
    return { ...antes, d: x.d, tipo: x.tipo === 'movil' ? 'movil' : 'pc', nombre: corto(info.nombre, 40) || 'Aparato', online: !!x.online, visto: Number(x.visto) || 0 };
  }
  function ponEstado(d, c) {
    const a = aparatos.get(d), e = a && descifra(datos.clave, d, 'estado', c);
    if (!e) return;
    a.pestanas = limpiaPestanas(e.pestanas); a.medio = limpiaMedio(e.medio);
    /* Se guarda cuánto tiempo tiene, no su hora: los relojes de dos aparatos
       no coinciden y el video saldría adelantado o atrasado. */
    a.ts = Date.now();
  }
  function llega(texto) {
    if (texto === 'pong') { ultimoPong = Date.now(); return; }
    let m; try { m = JSON.parse(texto); } catch { return; }
    if (!m || !datos.clave) return;
    ultimoPong = Date.now();
    if (m.t === 'lista') {
      dentro = true; intento = 0;
      const nuevos = new Map();
      for (const x of m.aparatos || []) { const f = ficha(x); if (f) nuevos.set(x.d, f); }
      aparatos = nuevos;
      for (const x of m.aparatos || []) if (x.estado) ponEstado(x.d, x.estado);
      ultimaFirma = ''; mandaEstado(); cambia();
    } else if (m.t === 'aparato') {
      const f = ficha(m); if (!f) return;
      const nuevo = !aparatos.has(m.d);
      if (!f.online) { f.medio = null; for (const a of [...envios.values(), ...llegadas.values()]) if (a.con === m.d) anula(a, 'Se cortó la conexión', false); }
      aparatos.set(m.d, f);
      if (nuevo) op.avisa('nuevo', { d: f.d, nombre: f.nombre, tipo: f.tipo });
      cambia();
      if (f.online) { ultimaFirma = ''; mandaEstado(); }   // que lo primero que vea sea lo de ahora
    } else if (m.t === 'fuera') { aparatos.delete(m.d); cambia(); }
    else if (m.t === 'estado') { ponEstado(m.de, m.c); cambia(); }
    else if (m.t === 'msg') {
      if (m.guardado) manda({ t: 'ok', ids: [m.id] });
      if (vistos.includes(m.id)) return;
      vistos.push(m.id); if (vistos.length > 200) vistos.shift();
      const a = aparatos.get(m.de), o = a && descifra(datos.clave, m.de, 'msg', m.c);
      if (o) atiende(a, o, !!m.guardado);
    } else if (m.t === 'sin' || m.t === 'entregado' || m.t === 'guardado') {
      const f = esperas.get(m.id); if (f) { esperas.delete(m.id); f(m.t); }
    }
  }

  function apunta(r) { recibidos = [{ id: nuevoId(), ts: Date.now(), ...r }, ...recibidos].slice(0, RECIBIDOS); cambia(); }
  function atiende(a, o, guardado) {
    const de = { d: a.d, nombre: a.nombre, tipo: a.tipo };
    if (o.k === 'enlace' && esWeb(o.u)) {
      const r = { k: 'enlace', u: o.u, t: corto(o.t, 200) || o.u, de };
      apunta(r); op.avisa('enlace', r);
    } else if (o.k === 'texto' && typeof o.x === 'string' && o.x) {
      const r = { k: 'texto', x: o.x.slice(0, MAX_TEXTO), de };
      apunta(r); op.avisa('texto', r);
    } else if (o.k === 'seguir' && esWeb(o.u)) {
      op.avisa('seguir', { u: o.u, t: corto(o.t, 200), pos: num(o.pos, 0, 1e7) ?? 0, de, guardado });
    } else if (o.k === 'orden') {
      if (datos.control === false || guardado || !ORDENES.includes(o.a) || Math.abs(Date.now() - Number(o.ts)) > ORDEN_VIVE_MS * 5) return;
      if (o.a === 'abrir' && !esWeb(o.u)) return;
      op.avisa('orden', { a: o.a, tab: o.tab == null ? '' : corto(o.tab, 40), v: typeof o.v === 'boolean' ? o.v : num(o.v, -1e7, 1e7), u: o.u, de });
    } else if (o.k === 'pide-seguir') {
      if (datos.control !== false) op.avisa('pide-seguir', { tab: o.tab == null ? '' : corto(o.tab, 40), de });
    } else if (typeof o.k === 'string' && o.k.startsWith('archivo-')) archivo(a, o);
  }

  /* ---------- Lo que sale ---------- */
  const esperas = new Map();
  function manda(o) { if (!ws || ws.readyState !== 1) return false; try { ws.send(JSON.stringify(o)); return true; } catch { return false; } }
  // Resuelve 'entregado', 'guardado' (le llegará al encenderse) o 'sin' (no le llegó)
  function envia(para, o, guardar = false) {
    return new Promise((resuelve) => {
      if (!dentro || !datos.clave) { resuelve('sin'); return; }
      const id = nuevoId();
      const reloj = setTimeout(() => { esperas.delete(id); resuelve('sin'); }, 15000); reloj.unref?.();
      esperas.set(id, (r) => { clearTimeout(reloj); resuelve(r); });
      if (!manda({ t: 'msg', para, id, guardar, c: cifra(datos.clave, datos.id, 'msg', { ts: Date.now(), ...o }) })) { esperas.delete(id); clearTimeout(reloj); resuelve('sin'); }
    });
  }
  const hayAlguien = () => dentro && [...aparatos.values()].some((a) => a.online);
  function mandaEstado() {
    if (!dentro || relojEstado) return;
    const falta = ultimoEstado + ESTADO_MS - Date.now();
    if (falta > 0) { relojEstado = setTimeout(() => { relojEstado = null; mandaEstado(); }, falta); relojEstado.unref?.(); return; }
    // La posición del video corre sola: quien lo recibe la calcula. Solo cuenta si salta.
    const m = estado.medio;
    const firma = JSON.stringify([estado.pestanas, m && [m.id, m.tit, m.u, m.dur | 0, m.pausa, Math.round(m.vol * 100), m.mudo, m.pausa ? m.pos | 0 : Math.round((Date.now() / 1000 - m.pos - (Date.now() - m.medido) / 1000) / 3)]]);
    if (firma === ultimaFirma) return;
    ultimaFirma = firma; ultimoEstado = Date.now();
    const medio = m ? { ...m, pos: m.pausa ? m.pos : m.pos + (Date.now() - m.medido) / 1000 } : null;
    if (medio) delete medio.medido;
    manda({ t: 'estado', c: cifra(datos.clave, datos.id, 'estado', { pestanas: estado.pestanas, medio, ts: Date.now() }) });
  }

  /* ---------- Archivos ---------- */
  function anula(a, motivo, avisar = true) {
    if (a.fin) return; a.fin = true;
    clearTimeout(a.reloj); envios.delete(a.aid); llegadas.delete(a.aid);
    if (a.fd != null) { try { fs.closeSync(a.fd); } catch { /* ya cerrado */ } a.fd = null; }
    if (a.entra && a.tmp) { try { fs.unlinkSync(a.tmp); } catch { /* no llegó a crearse */ } }
    if (avisar) envia(a.con, { k: 'archivo-no', aid: a.aid, motivo });
    op.avisa('archivo', { aid: a.aid, nombre: a.nombre, entra: !!a.entra, estado: 'cancelado', motivo });
    if (a.resuelve) a.resuelve({ ok: false, error: motivo });
    cambia();
  }
  const vigila = (a) => { clearTimeout(a.reloj); a.reloj = setTimeout(() => anula(a, 'El otro aparato dejó de responder'), ARCHIVO_PARADO_MS); a.reloj.unref?.(); };

  async function mandaArchivo(para, ruta) {
    const ap = aparatos.get(para);
    if (!ap || !ap.online || !dentro) return { ok: false, error: 'Ese aparato no está conectado ahora' };
    let st; try { st = fs.statSync(ruta); } catch { return { ok: false, error: 'No se pudo leer el archivo' }; }
    if (!st.isFile()) return { ok: false, error: 'Solo se pueden enviar archivos, no carpetas' };
    if (st.size > MAX_ARCHIVO) return { ok: false, error: 'El archivo pasa de 100 MB' };
    if (!st.size) return { ok: false, error: 'El archivo está vacío' };
    const a = { aid: nuevoId(), nombre: path.basename(ruta), tam: st.size, con: para, hecho: 0, n: Math.ceil(st.size / TROZO), sig: 0, ok: -1, sha: crypto.createHash('sha256') };
    try { a.fd = fs.openSync(ruta, 'r'); } catch { return { ok: false, error: 'No se pudo leer el archivo' }; }
    envios.set(a.aid, a); vigila(a); cambia();
    return new Promise((resuelve) => {
      a.resuelve = resuelve;
      envia(para, { k: 'archivo-ini', aid: a.aid, nombre: a.nombre, mime: '', tam: a.tam, n: a.n }).then((r) => { if (r === 'sin') anula(a, 'No le llegó', false); else empuja(a); });
    });
  }
  function empuja(a) {
    while (!a.fin && a.sig < a.n && a.sig - a.ok <= VENTANA) {
      const largo = Math.min(TROZO, a.tam - a.sig * TROZO), b = Buffer.allocUnsafe(largo);
      let leidos = 0; try { leidos = fs.readSync(a.fd, b, 0, largo, a.sig * TROZO); } catch { /* abajo */ }
      if (leidos !== largo) { anula(a, 'El archivo cambió mientras se enviaba'); return; }
      a.sha.update(b);
      envia(a.con, { k: 'archivo-trozo', aid: a.aid, i: a.sig, b: b.toString('base64') });
      a.sig++;
    }
  }
  function archivo(ap, o) {
    const aid = /^[A-Za-z0-9_-]{6,64}$/.test(o.aid || '') ? o.aid : null; if (!aid) return;
    if (o.k === 'archivo-ok') {
      const a = envios.get(aid); if (!a || a.con !== ap.d || !Number.isInteger(o.i) || o.i <= a.ok || o.i >= a.sig) return;
      a.ok = o.i; a.hecho = Math.min(a.tam, (o.i + 1) * TROZO); vigila(a);
      if (a.ok === a.n - 1) {
        a.fin = true; clearTimeout(a.reloj); fs.closeSync(a.fd); envios.delete(aid);
        envia(ap.d, { k: 'archivo-fin', aid, sha256: a.sha.digest('hex') });
        op.avisa('archivo', { aid, nombre: a.nombre, entra: false, estado: 'enviado' }); a.resuelve({ ok: true });
      } else empuja(a);
      cambia(); return;
    }
    if (o.k === 'archivo-no') { const a = envios.get(aid) || llegadas.get(aid); if (a && a.con === ap.d) anula(a, corto(o.motivo, 100) || 'Cancelado en el otro aparato', false); return; }
    if (o.k === 'archivo-ini') {
      const tam = o.tam, n = o.n;
      if (llegadas.has(aid) || !Number.isInteger(tam) || tam < 1 || !Number.isInteger(n) || n < 1 || n > 100000) return;
      if (tam > MAX_ARCHIVO || llegadas.size >= 3) { envia(ap.d, { k: 'archivo-no', aid, motivo: tam > MAX_ARCHIVO ? 'El archivo pasa de 100 MB' : 'Ya hay otros archivos llegando' }); return; }
      const a = { aid, entra: true, con: ap.d, nombre: nombreLimpio(o.nombre), tam, n, i: 0, hecho: 0, sha: crypto.createHash('sha256') };
      a.tmp = path.join(op.carpeta(), '.naviris-' + nuevoId() + '.part');
      try { a.fd = fs.openSync(a.tmp, 'wx'); } catch { envia(ap.d, { k: 'archivo-no', aid, motivo: 'No se pudo guardar en el ordenador' }); return; }
      llegadas.set(aid, a); vigila(a); cambia(); return;
    }
    const a = llegadas.get(aid); if (!a || a.con !== ap.d) return;
    if (o.k === 'archivo-trozo') {
      const b = typeof o.b === 'string' ? Buffer.from(o.b, 'base64') : null;
      if (o.i !== a.i || !b || !b.length || b.length > TROZO || a.hecho + b.length > a.tam) { anula(a, 'El archivo llegó mal'); return; }
      try { fs.writeSync(a.fd, b); } catch { anula(a, 'No hay sitio en el disco'); return; }
      a.sha.update(b); a.hecho += b.length; a.i++; vigila(a);
      envia(ap.d, { k: 'archivo-ok', aid, i: o.i }); cambia();
    } else if (o.k === 'archivo-fin') {
      if (a.hecho !== a.tam || a.i !== a.n || a.sha.digest('hex') !== o.sha256) { anula(a, 'El archivo llegó incompleto'); return; }
      a.fin = true; clearTimeout(a.reloj); llegadas.delete(aid);
      let destino = '';
      try { fs.closeSync(a.fd); destino = op.nombreLibre(op.carpeta(), a.nombre); fs.renameSync(a.tmp, destino); }
      catch { op.avisa('archivo', { aid, nombre: a.nombre, entra: true, estado: 'cancelado', motivo: 'No se pudo guardar en Descargas' }); cambia(); return; }
      const r = { k: 'archivo', nombre: path.basename(destino), ruta: destino, tam: a.tam, de: { d: ap.d, nombre: ap.nombre, tipo: ap.tipo } };
      apunta(r); op.avisa('archivo', { aid, estado: 'recibido', entra: true, ...r });
    }
  }

  /* ---------- Para fuera ---------- */
  async function api(ruta, cuerpo) {
    try {
      const r = await pide(base + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(cuerpo || {}) });
      return await r.json();
    } catch { return { ok: false, error: 'Sin conexión con el servidor' }; }
  }
  return {
    resumen, hayAlguien, envia, mandaArchivo,
    cuenta(t) { if (t === token) return; corta(); token = t || ''; intento = 0; if (token) conecta(); cambia(); },
    salir() { token = ''; olvidaTodo(); datos.id = nuevoId(); guarda(); },
    // Al despertar el equipo la conexión parece viva y no lo está: se hace otra
    despierta() { if (ws) { const s = ws; ws = null; dentro = false; clearInterval(relojPing); s.onclose = null; try { s.close(); } catch { /* ya caída */ } } intento = 0; conecta(); cambia(); },
    reintenta() { if (!dentro) { intento = 0; if (!ws) conecta(); } },
    async nuevoVinculo() {
      if (!token) return { ok: false, error: 'Entra primero en tu cuenta Naviris' };
      const r = await api('/par/nuevo');
      if (!r.ok) return r;
      if (!datos.clave) { datos.clave = crypto.randomBytes(32); guarda(); }
      conecta(); cambia();
      return { ok: true, texto: textoVinculo(r.codigo, datos.clave), caduca: Date.now() + 175000 };
    },
    // Otro ordenador: se pega el texto del QR y entra en la misma cuenta
    async canjea(texto) {
      const v = leeVinculo(texto);
      if (!v) return { ok: false, error: 'Ese código no es de Naviris' };
      const r = await api('/par/canjear', { codigo: v.codigo });
      if (!r.ok) return r;
      corta(); datos.clave = v.clave; guarda(); token = r.token; intento = 0; conecta();
      return { ok: true, token: r.token, email: r.email };
    },
    pon(e) {   // lo que se ve en este ordenador: { pestanas } y/o { medio }
      if (e.pestanas) estado.pestanas = limpiaPestanas(e.pestanas);
      if ('medio' in e) { estado.medio = limpiaMedio(e.medio); if (estado.medio) estado.medio.medido = Date.now(); }
      mandaEstado();
    },
    olvida(d) { return manda({ t: 'olvidar', d }); },
    control(si) { datos.control = !!si; guarda(); cambia(); },
    cancela(aid) { const a = envios.get(aid) || llegadas.get(aid); if (a) anula(a, 'Cancelado'); },
    vaciaRecibidos() { recibidos = []; cambia(); },
    cierra: corta
  };
}

module.exports = { creaEnlace, cifra, descifra, textoVinculo, leeVinculo, nombreLimpio, limpiaPestanas, limpiaMedio, esWeb, SERVIDOR };
