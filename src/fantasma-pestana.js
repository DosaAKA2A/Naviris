// La pestaña que se lleva en la mano (Dosa, 2026-12-20: «que se entienda que se
// despega»). Al salir de la barra, la pestaña se ve como una tarjeta pegada al
// ratón, dentro y FUERA de la ventana: por eso es una ventanita propia, sin foco
// y atravesable por el ratón. Dice qué pasará al soltar.
'use strict';

const ANCHO = 264, ALTO = 206;
const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

function pagina({ titulo, icono, claro }) {
  const c = claro ? { f: '#ffffff', t: '#22242b', d: '#5d5f66', l: 'rgba(18,20,26,.14)', h: '#eceef2' }
    : { f: '#1c1c1f', t: '#f1f1f2', d: '#a3a3a8', l: 'rgba(255,255,255,.16)', h: '#2a2a2e' };
  const img = /^data:image\//.test(icono || '') ? `<img id="i" src="${esc(icono)}">` : '';
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(`<!DOCTYPE html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<style>*{box-sizing:border-box;margin:0}body{font:500 12.5px "Segoe UI Variable Text","Segoe UI",sans-serif;color:${c.t};padding:8px;overflow:hidden}
#t{background:${c.f};border:1px solid ${c.l};border-radius:12px;overflow:hidden;box-shadow:0 6px 14px rgba(0,0,0,.34);animation:e .18s cubic-bezier(.16,1,.3,1)}
@keyframes e{from{opacity:0;transform:scale(.9)}}@media (prefers-reduced-motion:reduce){#t{animation:none}}
#c{display:flex;align-items:center;gap:8px;height:34px;padding:0 11px}#i{width:16px;height:16px;object-fit:contain}#n{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#m{height:118px;background:${c.h} center top/cover no-repeat}#q{height:28px;display:flex;align-items:center;padding:0 11px;color:${c.d};font-size:12px}
body.dentro #m{display:none}body.dentro #q{color:${c.t}}</style>
<div id="t"><div id="c">${img}<span id="n">${esc(titulo)}</span></div><div id="m"></div><div id="q"></div></div>`);
}

function creaFantasma(BrowserWindow, datos, sesion) {
  const win = new BrowserWindow({
    width: ANCHO, height: ALTO, show: false, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false,
    resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    focusable: false, skipTaskbar: true, alwaysOnTop: true, title: 'Naviris — pestaña',
    webPreferences: { partition: sesion, sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  win.setIgnoreMouseEvents(true);
  win.setAlwaysOnTop(true, 'pop-up-menu');
  let lista = false, texto = '', dentro = false, mini = null;
  const pinta = () => {
    if (!lista || win.isDestroyed()) return;
    win.webContents.executeJavaScript(`document.body.className=${JSON.stringify(dentro ? 'dentro' : '')};document.getElementById('q').textContent=${JSON.stringify(texto)};` +
      (mini ? `document.getElementById('m').style.backgroundImage=${JSON.stringify('url(' + mini + ')')};` : '')).catch(() => {});
    mini = null;
  };
  win.webContents.once('did-finish-load', () => { lista = true; pinta(); if (!win.isDestroyed()) win.showInactive(); });
  win.loadURL(pagina(datos)).catch(() => {});
  return {
    mueve(x, y) { if (!win.isDestroyed()) win.setPosition(Math.round(x - 46), Math.round(y - 18)); },
    di(t, d) { if (t === texto && d === dentro) return; texto = t; dentro = d; pinta(); },
    miniatura(url) { if (/^data:image\//.test(url)) { mini = url; pinta(); } },
    quita() { if (!win.isDestroyed()) win.destroy(); }
  };
}

// La ventana de más arriba que hay bajo el punto. `ventanas`, de la usada hace más a la más reciente.
function ventanaEn(ventanas, x, y) {
  for (const w of [...ventanas].reverse()) {
    if (w.isDestroyed() || w.isMinimized()) continue;
    const b = w.getBounds();
    if (x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height) return w;
  }
  return null;
}
// Dónde nace la ventana despegada: con la pestaña bajo el ratón y entera en la pantalla.
function sitioNueva({ x, y, ancho, alto, area }) {
  const width = Math.min(ancho, area.width), height = Math.min(alto, area.height);
  const entre = (v, a, b) => Math.round(Math.max(a, Math.min(v, b)));
  return { x: entre(x - 130, area.x, area.x + area.width - width), y: entre(y - 24, area.y, area.y + area.height - height), width, height };
}

module.exports = { creaFantasma, ventanaEn, sitioNueva, pagina };
