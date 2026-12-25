// El icono de Naviris cambia con el tema (Dosa, 2026-12-20): Grabado es el de
// siempre (el del ejecutable) y los demás temas llevan el suyo.
// La ventana lo cambia al momento con setIcon. Los accesos directos del
// escritorio, el menú Inicio y la barra de tareas tienen su propio icono en el
// .lnk: se reescribe SOLO ese dato, y solo si el acceso es de este Naviris y
// lleva un icono nuestro (si la persona le puso otro, se respeta).
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const BASE = 'grabado';
const POR_TEMA = { rojo: 'rojo', azul: 'azul', rosanegro: 'rosanegro', oscuro: 'acido', claro: 'claro', rosa: 'cristal' };
const iconoDeTema = (tema) => (Object.hasOwn(POR_TEMA, tema) ? POR_TEMA[tema] : BASE);

// Windows no lee dentro del asar: el .ico se copia a la carpeta de datos.
function rutaIcono(tema, datos) {
  const nombre = iconoDeTema(tema) + '.ico';
  const origen = fs.readFileSync(path.join(__dirname, 'iconos', nombre));
  const destino = path.join(datos, 'iconos', nombre);
  try { if (fs.readFileSync(destino).equals(origen)) return destino; } catch { /* aún no está */ }
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, origen);
  return destino;
}

const misma = (a, b) => path.normalize(String(a || '')).toLowerCase() === path.normalize(String(b || '')).toLowerCase();

// `carpetas`: dónde buscar accesos directos. Devuelve los que cambió.
function cambiaAccesos({ shell, carpetas, exe, tema, datos }) {
  const base = iconoDeTema(tema) === BASE;
  const icon = base ? exe : rutaIcono(tema, datos);
  const cambiados = [];
  for (const carpeta of carpetas) {
    let nombres = [];
    try { nombres = fs.readdirSync(carpeta).filter((n) => /\.lnk$/i.test(n)); } catch { continue; }
    for (const n of nombres) {
      const lnk = path.join(carpeta, n);
      try {
        const d = shell.readShortcutLink(lnk);
        if (!misma(d.target, exe)) continue;
        const actual = d.icon || exe;
        if (!misma(actual, exe) && !misma(path.dirname(actual), path.join(datos, 'iconos'))) continue;
        if (misma(actual, icon)) continue;
        if (shell.writeShortcutLink(lnk, 'update', { target: d.target, icon, iconIndex: 0 })) cambiados.push(lnk);
      } catch { /* acceso ilegible o protegido: se queda como está */ }
    }
  }
  return cambiados;
}

/* La identidad con la que la barra de tareas conoce a esta instalación: la que lleva su acceso
   directo. Se le da también a la ventana de la VPN, que es otro proceso (vpn-espacio.js). */
function identidad({ shell, carpetas, exe }) {
  for (const carpeta of carpetas) {
    let nombres = [];
    try { nombres = fs.readdirSync(carpeta).filter((n) => /\.lnk$/i.test(n)); } catch { continue; }
    for (const n of nombres) try { const d = shell.readShortcutLink(path.join(carpeta, n)); if (misma(d.target, exe) && d.appUserModelId) return d.appUserModelId; } catch { /* ilegible */ }
  }
  return '';
}

module.exports = { iconoDeTema, rutaIcono, cambiaAccesos, identidad };
