/* Enlace en el escritorio: une src/enlace.js (la conexión) con el navegador.
   Junta las pestañas de todas las ventanas normales, sigue lo que suena, hace
   lo que pide otro aparato y habla con el panel «Mis aparatos»
   (renderer/enlace-panel.js). Lo privado y los espacios protegidos no salen:
   la interfaz no los manda. */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { creaEnlace, esWeb } = require('./enlace');
const medios = require('./medio-enlace');

/* ctx: { app, ipcMain, soloUI, winOf, safeStorage, webContents, dialog, Notification,
          powerMonitor, archivo (ruta de sus datos), escribe, ventana() (la normal más reciente o null),
          ventanas() (las normales), abre(url), carpeta(), nombreLibre, apuntaDescarga } */
function monta(ctx) {
  const { ipcMain, soloUI, winOf, safeStorage } = ctx;
  const porVentana = new Map();   // id de ventana -> [{ id, wc, u, t, act }]
  /* Los webContents que han sonado, el último al final. La interfaz tarda un poco
     en contar sus pestañas y las privadas no las cuenta nunca: quién manda se
     decide al medir, con la lista delante. */
  const sonaron = new Set();
  let reloj = null, midiendo = false;

  const lee = () => {
    try {
      const j = JSON.parse(fs.readFileSync(ctx.archivo, 'utf8'));
      return { id: j.id, control: j.control !== false, clave: j.enc ? Buffer.from(safeStorage.decryptString(Buffer.from(j.enc, 'base64')), 'base64') : null };
    } catch { return null; }
  };
  const guarda = (d) => {
    try { ctx.escribe(ctx.archivo, JSON.stringify({ v: 1, id: d.id, control: d.control !== false, enc: d.clave ? safeStorage.encryptString(d.clave.toString('base64')).toString('base64') : null })); }
    catch (e) { console.warn('[Naviris] No se pudo guardar Enlace:', e.message); }
  };
  const aTodas = (canal, d) => { for (const w of ctx.ventanas()) if (!w.isDestroyed()) w.webContents.send(canal, d); };
  const aUna = (canal, d) => { const w = ctx.ventana(); if (w) w.webContents.send(canal, d); return !!w; };
  const trae = (w) => { if (!w || !w.isVisible()) return; if (w.isMinimized()) w.restore(); w.focus(); };

  const enlace = creaEnlace({
    lee, guarda, avisa, nombre: os.hostname() || 'Ordenador', version: ctx.app.getVersion(), tipo: 'pc',
    carpeta: ctx.carpeta, nombreLibre: ctx.nombreLibre,
    servidor: ctx.app.isPackaged ? undefined : process.env.NAVIRIS_ENLACE_PRUEBA   // solo en desarrollo
  });

  /* ---------- Pestañas y lo que suena ---------- */
  const todas = () => [...porVentana.values()].flat();
  const pestanaPorId = (id) => todas().find((p) => p.id === id) || null;
  const enSonido = () => { const l = todas(); for (const id of [...sonaron].reverse()) { const p = l.find((x) => x.wc === id); if (p) return p; } return null; };
  const wcDe = (id) => { const p = id ? pestanaPorId(id) : null, n = p ? p.wc : (enSonido() || {}).wc; const wc = n == null ? null : ctx.webContents.fromId(n); return wc && !wc.isDestroyed() ? wc : null; };
  function mandaPestanas() { enlace.pon({ pestanas: todas().map(({ id, u, t, act }) => ({ id, u, t, act })) }); }
  async function mideMedio() {
    if (midiendo) return; midiendo = true;
    try {
      const p = enSonido(), wc = p && wcDe(p.id);
      const x = wc ? await medios.busca(wc) : null;
      if (!x) { enlace.pon({ medio: null }); return; }
      let sitio = ''; try { sitio = new URL(p.u).hostname.replace(/^www\./, ''); } catch { /* sin sitio */ }
      enlace.pon({ medio: { ...x.medio, id: p.id, u: p.u, tit: x.medio.tit || p.t, sitio } });
    } finally { midiendo = false; }
  }
  // Solo se mide si hay otro aparato mirando y algo ha sonado: sin eso, cero trabajo
  function relojMedio() {
    const hace = enlace.hayAlguien() && sonaron.size > 0;
    if (hace && !reloj) { mideMedio(); reloj = setInterval(mideMedio, 3000); }
    else if (!hace && reloj) { clearInterval(reloj); reloj = null; }
  }
  ctx.app.on('web-contents-created', (_e, wc) => {
    if (wc.getType() !== 'webview') return;
    wc.on('media-started-playing', () => { sonaron.delete(wc.id); sonaron.add(wc.id); relojMedio(); if (reloj) mideMedio(); });
    wc.on('media-paused', () => { if (reloj) mideMedio(); });
    const id = wc.id;
    wc.once('destroyed', () => { if (!sonaron.delete(id)) return; relojMedio(); if (reloj) mideMedio(); else enlace.pon({ medio: null }); });
  });

  /* ---------- Lo que pide otro aparato ---------- */
  function notifica(titulo, cuerpo, alPulsar) {
    const w = ctx.ventana();
    if ((w && w.isFocused()) || !ctx.Notification.isSupported()) return;
    const n = new ctx.Notification({ title: titulo, body: cuerpo, silent: true });
    n.on('click', () => { trae(ctx.ventana()); alPulsar?.(); });
    n.show();
  }
  async function continuar(d, id) {   // manda a `d` lo que suena aquí, en su segundo, y lo pausa
    const wc = wcDe(id); if (!wc) return { ok: false, error: 'No hay ningún video abierto' };
    const x = await medios.busca(wc); if (!x) return { ok: false, error: 'No hay ningún video en esa pestaña' };
    const u = wc.getURL(); if (!esWeb(u)) return { ok: false, error: 'Esa página no se puede abrir en otro aparato' };
    const r = await enlace.envia(d, { k: 'seguir', u, t: x.medio.tit || wc.getTitle(), pos: x.medio.pos }, true);
    if (r === 'sin') return { ok: false, error: 'No se pudo enviar' };
    await medios.ordena(wc, 'pausa'); mideMedio();
    return { ok: true, guardado: r === 'guardado' };
  }
  async function hazOrden(o) {
    if (o.a === 'abrir') { if (!aUna('enlace:llega', { k: 'enlace', u: o.u, t: o.u, de: o.de, ya: true })) ctx.abre(o.u); return; }
    if (o.a === 'activar' || o.a === 'cerrar') {
      const p = pestanaPorId(o.tab); if (!p) return;
      const w = ctx.ventanas().find((v) => v.id === p.ventana); if (!w) return;
      w.webContents.send('enlace:orden', { a: o.a, id: p.local });
      if (o.a === 'activar') trae(w);
      return;
    }
    const wc = wcDe(o.tab); if (!wc) return;
    await medios.ordena(wc, o.a, o.v);
    setTimeout(mideMedio, 200);
  }
  function avisa(tipo, d) {
    if (tipo === 'cambia') { aTodas('enlace:cambia', d); relojMedio(); return; }
    if (tipo === 'orden') { hazOrden(d).catch(() => {}); return; }
    if (tipo === 'pide-seguir') { continuar(d.de.d, d.tab).catch(() => {}); return; }
    if (tipo === 'archivo' && d.estado === 'recibido') {
      // La marca de Windows de «viene de fuera»: SmartScreen lo revisa si es un programa
      fs.writeFile(d.ruta + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\n', () => {});
      ctx.apuntaDescarga(d.ruta);
      notifica('Archivo de ' + d.de.nombre, d.nombre, () => aUna('enlace:llega', { k: 'ver' }));
    } else if (tipo === 'enlace' || tipo === 'seguir') notifica((tipo === 'seguir' ? 'Sigue viéndolo desde ' : 'Página de ') + d.de.nombre, d.t || d.u);
    else if (tipo === 'texto') notifica('Texto de ' + d.de.nombre, d.x.slice(0, 120), () => aUna('enlace:llega', { k: 'ver' }));
    if (!aUna('enlace:llega', { ...d, k: tipo }) && (tipo === 'enlace' || tipo === 'seguir')) ctx.abre(d.u);
  }

  /* ---------- La interfaz ---------- */
  ipcMain.on('enlace:cuenta', soloUI((_e, t) => enlace.cuenta(typeof t === 'string' && /^[0-9a-f]{64}$/.test(t) ? t : '')));
  ipcMain.on('enlace:salir', soloUI(() => enlace.salir()));
  ipcMain.on('enlace:pestanas', soloUI((e, lista) => {
    const w = winOf(e); if (!w || !ctx.ventanas().includes(w) || !Array.isArray(lista)) return;
    if (!porVentana.has(w.id)) w.once('closed', () => { porVentana.delete(w.id); mandaPestanas(); });
    porVentana.set(w.id, lista.slice(0, 200).map((p) => ({ id: w.id + '.' + p.id, ventana: w.id, local: p.id, wc: Number.isInteger(p.wc) ? p.wc : null, u: p.u, t: p.t, act: !!p.act })));
    mandaPestanas(); relojMedio();
  }));
  ipcMain.handle('enlace:estado', soloUI(() => enlace.resumen()));
  ipcMain.handle('enlace:vincula', soloUI(async () => {
    const r = await enlace.nuevoVinculo(); if (!r.ok) return r;
    const qr = require('./qrcode')(0, 'M');   // solo se carga al enseñar un QR
    qr.addData(r.texto); qr.make();
    const n = qr.getModuleCount();
    return { ...r, qr: Array.from({ length: n }, (_, f) => Array.from({ length: n }, (_x, c) => (qr.isDark(f, c) ? '1' : '0')).join('')) };
  }));
  ipcMain.handle('enlace:canjea', soloUI((_e, t) => enlace.canjea(t)));
  ipcMain.handle('enlace:envia', soloUI(async (_e, d, o) => {
    if (!o || typeof o !== 'object') return 'sin';
    if (o.k === 'enlace' && esWeb(o.u)) return enlace.envia(d, { k: 'enlace', u: o.u, t: String(o.t || '').slice(0, 200) }, true);
    if (o.k === 'texto' && typeof o.x === 'string' && o.x.trim()) return enlace.envia(d, { k: 'texto', x: o.x.slice(0, 20000) }, true);
    if (o.k === 'orden') return enlace.envia(d, { k: 'orden', a: o.a, tab: o.tab, v: o.v, u: o.u });
    if (o.k === 'pide-seguir') return enlace.envia(d, { k: 'pide-seguir', tab: o.tab });
    return 'sin';
  }));
  ipcMain.handle('enlace:sigue-alli', soloUI((e, d, local) => { const w = winOf(e); return continuar(d, local == null || !w ? '' : w.id + '.' + local); }));
  ipcMain.handle('enlace:pon-en', soloUI((_e, wcId, pos) => { const wc = ctx.webContents.fromId(wcId); return wc && wc.getType() === 'webview' ? medios.sigueEn(wc, Number(pos) || 0) : false; }));
  ipcMain.handle('enlace:archivos', soloUI(async (e, d, rutas) => {
    if (!Array.isArray(rutas) || !rutas.length) {
      const r = await ctx.dialog.showOpenDialog(winOf(e), { title: 'Enviar archivos', properties: ['openFile', 'multiSelections'] });
      if (r.canceled) return { ok: true, nada: true };
      rutas = r.filePaths;
    }
    let ultimo = { ok: true };
    for (const ruta of rutas.slice(0, 20)) if (typeof ruta === 'string') { ultimo = await enlace.mandaArchivo(d, ruta); if (!ultimo.ok) return ultimo; }
    return ultimo;
  }));
  ipcMain.on('enlace:cancela', soloUI((_e, aid) => enlace.cancela(aid)));
  ipcMain.on('enlace:olvida', soloUI((_e, d) => enlace.olvida(d)));
  ipcMain.on('enlace:control', soloUI((_e, si) => enlace.control(si)));
  ipcMain.on('enlace:vacia', soloUI(() => enlace.vaciaRecibidos()));
  ctx.powerMonitor.on('resume', () => setTimeout(() => enlace.despierta(), 3000));   // que vuelva antes la red
  ipcMain.on('enlace:reintenta', soloUI(() => enlace.reintenta()));
  return enlace;
}
module.exports = { monta };
