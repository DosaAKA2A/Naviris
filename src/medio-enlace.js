/* Lo que suena en una pestaña, para el mando a distancia de Enlace: buscar el
   video o audio (en todos los marcos, como minireproductor.js), leerlo y
   mandarle órdenes. Los valores salen de la página, así que quien los recibe
   los limpia (enlace.js, limpiaMedio). Sin Electron: recibe el webContents. */
'use strict';

// El que suena; si ninguno suena, el más largo de los que ya han cargado.
const BUSCA = `const medios = [];
  const mira = (raiz) => { for (const m of raiz.querySelectorAll('video,audio')) medios.push(m); for (const el of raiz.querySelectorAll('*')) if (el.shadowRoot) mira(el.shadowRoot); };
  mira(document);
  const dur = (m) => (isFinite(m.duration) ? m.duration : 0);
  const m = medios.filter((x) => x.readyState > 0).sort((a, b) => ((!b.paused && !b.muted) - (!a.paused && !a.muted)) || (!b.paused - !a.paused) || (dur(b) - dur(a)))[0];`;
const LEE = `(() => { ${BUSCA}
  if (!m || (dur(m) > 0 && dur(m) < 3)) return null;
  let tit = ''; try { const d = navigator.mediaSession && navigator.mediaSession.metadata; if (d && d.title) tit = d.artist ? d.title + ' · ' + d.artist : d.title; } catch {}
  return { tit: String(tit).slice(0, 200), pos: m.currentTime, dur: dur(m), pausa: m.paused || m.ended, vol: m.volume, mudo: m.muted };
})()`;

const marcos = (wc) => { try { return wc.mainFrame.framesInSubtree.filter((f) => /^https?:/.test(f.url)); } catch { return []; } };
const conTope = (p, ms = 1500) => Promise.race([p, new Promise((r) => { const t = setTimeout(() => r(null), ms); t.unref?.(); })]).catch(() => null);

// { marco, medio } del mejor de la pestaña, o null
async function busca(wc) {
  const l = (await Promise.all(marcos(wc).map(async (marco) => ({ marco, medio: await conTope(marco.executeJavaScript(LEE)) })))).filter((x) => x.medio && typeof x.medio === 'object');
  l.sort((a, b) => (a.medio.pausa - b.medio.pausa) || (b.medio.dur - a.medio.dur));
  return l[0] || null;
}

const HACE = {
  play: () => 'm.play()', pausa: () => 'm.pause()',
  salta: (v) => `m.currentTime = Math.max(0, Math.min(dur(m) || 1e9, m.currentTime + (${Number(v) || 0})))`,
  ir: (v) => `m.currentTime = Math.max(0, Math.min(dur(m) || 1e9, ${Number(v) || 0}))`,
  vol: (v) => `(m.muted = false, m.volume = ${Math.min(1, Math.max(0, Number(v) || 0))})`,
  mudo: (v) => `m.muted = ${!!v}`
};
async function ordena(wc, a, v) {
  if (!Object.hasOwn(HACE, a)) return false;
  const x = await busca(wc); if (!x) return false;
  // Con gesto de usuario: sin él, Chromium no deja que un video con sonido arranque solo
  await conTope(x.marco.executeJavaScript(`(async () => { ${BUSCA} if (m) { try { await (${HACE[a](v)}); } catch {} } return true; })()`, true));
  return true;
}

/* Seguir un video donde iba en otro aparato: se espera a que cargue, se pone en
   su segundo y se le da a play. Hay reproductores que al arrancar vuelven a su
   posición guardada, por eso se comprueba y se repite una vez. */
async function sigueEn(wc, pos, topeMs = 45000) {
  const fin = Date.now() + topeMs;
  let puestas = 0;
  while (Date.now() < fin && !wc.isDestroyed()) {
    const x = await busca(wc);
    if (x && (x.medio.dur === 0 || x.medio.dur > pos - 5)) {
      if (Math.abs(x.medio.pos - pos) > 6) { if (puestas++ >= 3) return false; await ordena(wc, 'ir', pos); }
      else if (x.medio.pausa) { if (puestas++ >= 3) return true; await ordena(wc, 'play'); }
      else return true;
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  return false;
}
module.exports = { busca, ordena, sigueEn };
