// Coste de la interfaz de Naviris: arranque, muchas pestañas, navegación, reposo y fugas.
// Todo con páginas locales, en segundo plano y en silencio. Sirve para comparar dos copias del
// código con pasadas intercaladas (antes/después): cada una es una carpeta con su src/ y package.json.
// Uso: node benchmark/interfaz.cjs <repeticiones> <partes> <carpeta>[,<carpeta>…]
//   partes: arranque, pestanas, navega, reposo, fugas (separadas por comas) o «todo»
// Puerto CDP: NAVIRIS_E2E_PUERTO (9510 por defecto). NAVIRIS_LISTAS: carpeta con adblock/ y
// peligros/ que se copian al perfil, para medir con las listas de verdad. NAVIRIS_FRENO=6: la
// interfaz corre seis veces más lenta (freno de CPU de Chromium), como en un equipo modesto.
'use strict';
process.env.NAVIRIS_E2E_PUERTO ||= '9510';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { spawn } = require('node:child_process');
const { conecta, lista, hasta, espera, PUERTO } = require('../test/e2e/naviris');

const REPS = Number(process.argv[2]) || 3;
const PARTES = (process.argv[3] || 'todo') === 'todo' ? ['arranque', 'pestanas', 'navega', 'reposo', 'fugas'] : process.argv[3].split(',');
const CARPETAS = (process.argv[4] || path.join(__dirname, '..')).split(',').map((c) => path.resolve(c));
const FRENO = Number(process.env.NAVIRIS_FRENO) || 1;
const VIVAS = 12, DORMIDAS = 38;

const mediana = (v) => { const s = [...v].sort((a, b) => a - b); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const r1 = (x) => Math.round(x * 10) / 10;

let WEB = 0;
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  if (/\.(png|js|css)$/.test(u.pathname)) { r.setHeader('content-type', u.pathname.endsWith('.js') ? 'text/javascript' : u.pathname.endsWith('.css') ? 'text/css' : 'image/png'); r.setHeader('cache-control', 'no-store'); return r.end(u.pathname.endsWith('.png') ? Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') : '/* nada */'); }
  r.setHeader('content-type', 'text/html; charset=utf-8');
  const n = Number(u.searchParams.get('recursos')) || 0;
  r.end(`<!doctype html><title>Página ${u.pathname}</title><link rel="icon" href="/icono.png">${Array.from({ length: n }, (_, i) => `<img src="/r${i}.png?${u.search.slice(1)}">`).join('')}<h1>${u.pathname}</h1>${'<p class="a b">texto de relleno</p>'.repeat(200)}`);
});

/* ---------- Lanzar y cerrar ---------- */
async function lanza(repo, perfil) {
  const t0 = Date.now();
  const proc = spawn(require('electron'), [repo, `--remote-debugging-port=${PUERTO}`, `--user-data-dir=${perfil}`,
    '--host-resolver-rules=MAP x.com ~NOTFOUND, MAP *.x.com ~NOTFOUND, MAP twitter.com ~NOTFOUND, MAP *.twitter.com ~NOTFOUND', '--mute-audio'],
  { cwd: repo, stdio: 'ignore', env: { ...process.env, NAVIRIS_SIN_LISTAS: '1', NAVIRIS_SEGUNDO_PLANO: '1' } });
  const t = await hasta(async () => (await lista()).find((x) => x.type === 'page' && /index\.html/.test(x.url)), 40000);
  const ui = await conecta(t.webSocketDebuggerUrl);
  await hasta(() => ui.evalua('typeof createTab === "function" && tabs.length > 0 && typeof cr === "object"'));
  const cierra = async () => {
    ui.cierra();
    try {
      const v = await (await fetch(`http://127.0.0.1:${PUERTO}/json/version`)).json();
      const b = await conecta(v.webSocketDebuggerUrl); b.envia('Browser.close').catch(() => {});
    } catch { /* ya cerrada */ }
    for (let i = 0; i < 60 && proc.exitCode === null; i++) await espera(100);
    if (proc.exitCode === null) proc.kill();
    await espera(400);
  };
  return { ui, proc, cierra, t0 };
}
// CPU gastada por todos los procesos (s), del propio navegador: SystemInfo.getProcessInfo.
async function cpuTotal() {
  const v = await (await fetch(`http://127.0.0.1:${PUERTO}/json/version`)).json();
  const b = await conecta(v.webSocketDebuggerUrl);
  const p = (await b.envia('SystemInfo.getProcessInfo')).processInfo; b.cierra();
  return Object.fromEntries(p.map((x) => [x.type + ' ' + x.id, x.cpuTime]));
}
const difCpu = (a, b) => { const o = { total: 0 }; for (const [k, v] of Object.entries(b)) { const d = (v - (a[k] || 0)) * 1000, t = k.split(' ')[0]; o.total += d; o[t] = (o[t] || 0) + d; } return o; };
const nuevoPerfil = () => {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), 'naviris-interfaz-'));
  fs.writeFileSync(path.join(p, 'naviris-settings.json'), JSON.stringify({ sonidos: false }));
  if (process.env.NAVIRIS_LISTAS) fs.cpSync(process.env.NAVIRIS_LISTAS, p, { recursive: true });
  return p;
};
const borra = (p) => fs.rmSync(p, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 });

// Perfil con uso: 600 entradas de historial y 40 pestañas de la sesión anterior.
const SIEMBRA = `(() => {
  history = Array.from({ length: 600 }, (_, i) => ({ url: 'http://127.0.0.1:' + ${'WEBP'} + '/visita/' + i + '/' + 'x'.repeat(60), title: 'Una página visitada número ' + i, visits: 1 + i % 7, ts: Date.now() - i * 60000 }));
  store.set('naviris.history', history); return 1; })()`;
const siembra = (ui) => ui.evalua(SIEMBRA.replace('WEBP', WEB));

// Mide `f` (síncrona) y hasta que se pinta el fotograma siguiente. Devuelve [js, hasta pintar].
const AYUDAS = `window.__largas = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__largas.push(e.duration); }).observe({ entryTypes: ['longtask'] });
  window.__mide = (f) => new Promise((r) => { requestAnimationFrame(() => { const a = performance.now(); f(); const b = performance.now(); document.body.offsetWidth; requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r([b - a, performance.now() - a]); }; c.port2.postMessage(0); }); }); });
  window.__pausa = (ms) => new Promise((r) => setTimeout(r, ms)); 1`;

/* ---------- Partes ---------- */
const PARTE = {
  // Segundo arranque de un perfil con uso. Tiempos desde que Windows crea el proceso.
  async arranque(repo) {
    const perfil = nuevoPerfil();
    let n = await lanza(repo, perfil);
    await siembra(n.ui);
    await n.ui.evalua(`for (let i = 0; i < 40; i++) createTab('http://127.0.0.1:${WEB}/s' + i, false); saveSession(); 1`);
    await espera(1500); await n.cierra();
    const v = { listo: [], interfaz: [], visible: [], scripts: [] };
    for (let i = 0; i < 5; i++) {
      n = await lanza(repo, perfil);
      const a = await hasta(() => n.ui.evalua('window.navirisApp.centroInfo().then((x) => x.arranque && x.arranque.visible ? x.arranque : null)'));
      for (const k of ['listo', 'interfaz', 'visible']) v[k].push(a[k]);
      v.scripts.push(await n.ui.evalua('performance.getEntriesByType("navigation")[0].domContentLoadedEventStart'));
      await espera(800); await n.cierra();
    }
    borra(perfil);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => ['arranque ' + k + ' (ms)', mediana(x)]));
  },
  // 12 pestañas vivas y 38 dormidas.
  async pestanas(repo) {
    const perfil = nuevoPerfil(), n = await lanza(repo, perfil), { ui } = n;
    await siembra(ui); await ui.evalua(AYUDAS);
    await ui.evalua(`(async () => { for (let i = 0; i < ${DORMIDAS}; i++) createTab('http://127.0.0.1:${WEB}/d' + i, false);
      for (let i = 0; i < ${VIVAS}; i++) { createTab('http://127.0.0.1:${WEB}/v' + i); await __pausa(150); } return 1; })()`);
    await espera(3000);
    if (FRENO > 1) await ui.envia('Emulation.setCPUThrottlingRate', { rate: FRENO });
    await ui.evalua('window.__largas.length = 0; 1');
    const m = await ui.evalua(`(async () => {
      const med = (v) => { v.sort((a, b) => a - b); return v[v.length >> 1]; };
      const o = {}, vivas = () => tabs.filter((t) => t.webview);
      const serie = async (nombre, veces, f, pausa = 260) => { const js = [], pinta = []; for (let i = 0; i < veces; i++) { const [a, b] = await __mide(() => f(i)); js.push(a); pinta.push(b); await __pausa(pausa); } o[nombre + ' js (ms)'] = med(js); o[nombre + ' hasta pintar (ms)'] = med(pinta); };
      await serie('barra entera', 20, () => renderTabs(true), 30);
      await serie('barra: solo título', 20, (i) => { tabs[3].title = 'Título ' + i; renderTabs(); }, 30);
      await serie('barra sin cambios', 20, () => renderTabs(), 30);
      await serie('cambiar de pestaña', 24, (i) => { const v = vivas(); activateTab(v[i % v.length].id); });
      await serie('abrir hub', 12, () => createTab());
      await serie('cerrar', 12, () => closeTab(activeId));
      await serie('ir al hub y volver', 12, (i) => { const h = tabs.find((t) => t.kind === 'hub'), v = vivas(); activateTab(i % 2 || !h ? v[0].id : h.id); });
      await serie('guardar sesión', 20, () => saveSession(), 20);
      await serie('apuntar historial', 20, (i) => recordHistory('http://127.0.0.1:1/nueva/' + i, 'Nueva ' + i), 20);
      await serie('evento resize', 20, () => window.dispatchEvent(new Event('resize')), 30);
      const url = document.getElementById('urlbar'); url.focus();
      await serie('escribir en la barra', 14, (i) => { url.value = 'pagina visi'.slice(0, 1 + i % 11); url.dispatchEvent(new Event('input', { bubbles: true })); }, 200);
      url.value = ''; url.blur();
      o['tareas largas'] = window.__largas.length; o['tarea más larga (ms)'] = Math.max(0, ...window.__largas);
      return o; })()`);
    // Arrastre de verdad, con el ratón del navegador, y fotogramas durante el arrastre
    await ui.evalua(`renderTabs(true); window.__fr = []; let __u = 0; window.__sigue = true; (function f(t) { if (__u) __fr.push(t - __u); __u = t; if (window.__sigue) requestAnimationFrame(f); })(performance.now()); 1`);
    const p = await ui.evalua('(() => { const r = document.querySelectorAll("#tabstrip .tab")[2].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()');
    await ui.envia('Input.dispatchMouseEvent', { type: 'mousePressed', x: p[0], y: p[1], button: 'left', clickCount: 1 });
    await ui.evalua('__fr.length = 0; __largas.length = 0; 1');
    for (let i = 0; i < 80; i++) { await ui.envia('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0] + i * 8, y: p[1], button: 'left', buttons: 1 }); await espera(8); }
    const f = await ui.evalua('window.__sigue = false; ({ v: __fr, l: __largas.length })');
    await ui.envia('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p[0] + 640, y: p[1], button: 'left', clickCount: 1 });
    const tip = mediana(f.v);
    m['arrastre: fotogramas perdidos'] = f.v.filter((x) => x > tip * 1.5).length; m['arrastre: peor fotograma (ms)'] = Math.max(...f.v); m['arrastre: tareas largas'] = f.l;
    await n.cierra(); borra(perfil);
    return m;
  },
  // Una pestaña que navega 40 veces a una página con 60 recursos.
  async navega(repo) {
    const perfil = nuevoPerfil(), n = await lanza(repo, perfil), { ui } = n;
    await siembra(ui); await ui.evalua(AYUDAS);
    await ui.evalua(`createTab('http://127.0.0.1:${WEB}/n?recursos=1'); 1`); await espera(2500);
    const antes = await cpuTotal();
    const m = await ui.evalua(`(async () => { const w = activeTab().webview, v = []; __largas.length = 0;
      for (let i = 0; i < 40; i++) { const a = performance.now(); await w.loadURL('http://127.0.0.1:${WEB}/n' + i + '?recursos=60&v=' + i); v.push(performance.now() - a); await __pausa(150); }
      v.sort((a, b) => a - b); return { 'navegar con 60 recursos (ms)': (v[19] + v[20]) / 2, 'navegar: tareas largas de la interfaz': __largas.length }; })()`);
    const c = difCpu(antes, await cpuTotal());
    m['navegar: CPU del principal por página (ms)'] = c.browser / 40; m['navegar: CPU de todo por página (ms)'] = c.total / 40;
    await n.cierra(); borra(perfil);
    return m;
  },
  // Hub quieto 40 s: memoria por tipo de proceso y CPU de la interfaz (métricas de CDP).
  async reposo(repo) {
    const perfil = nuevoPerfil(), n = await lanza(repo, perfil), { ui } = n;
    await espera(15000);
    await ui.envia('Performance.enable');
    const met = async () => Object.fromEntries((await ui.envia('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    const a = await met(), ca = await cpuTotal(); await espera(40000); const b = await met(), cd = difCpu(ca, await cpuTotal());
    const mem = await ui.evalua('window.navirisApp.centroMemoria()');
    const o = { 'reposo: CPU de todo (ms en 40 s)': cd.total, 'reposo: CPU de la GPU (ms en 40 s)': cd.GPU || 0, 'reposo: CPU del principal (ms en 40 s)': cd.browser || 0, 'reposo: interfaz (ms en 40 s)': (b.TaskDuration - a.TaskDuration) * 1000, 'reposo: recálculos de estilo': b.RecalcStyleCount - a.RecalcStyleCount, 'reposo: memoria total (MB)': mem.totalKb / 1024 };
    for (const g of mem.grupos) o['reposo: ' + g.nombre + ' (MB)'] = g.kb / 1024;
    await n.cierra(); borra(perfil);
    return o;
  },
  // Abrir y cerrar 50 pestañas con página, dos veces: lo que quede de más en la segunda es fuga.
  async fugas(repo) {
    const perfil = nuevoPerfil(), n = await lanza(repo, perfil), { ui } = n;
    await ui.envia('Performance.enable'); await ui.evalua(AYUDAS);
    const foto = async () => { await espera(4000); await ui.envia('HeapProfiler.collectGarbage'); await ui.envia('HeapProfiler.collectGarbage'); await espera(500);
      const m = Object.fromEntries((await ui.envia('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
      const mem = await ui.evalua('window.navirisApp.centroMemoria()');
      return { kb: mem.totalKb, principal: (mem.grupos.find((g) => /principal/.test(g.nombre)) || {}).kb, procesos: mem.procesos, heap: m.JSHeapUsedSize, oyentes: m.JSEventListeners, nodos: m.Nodes }; };
    const vuelta = () => ui.evalua(`(async () => { for (let i = 0; i < 50; i++) { const t = createTab('http://127.0.0.1:${WEB}/f' + i); await __pausa(180); closeTab(t.id, true); } return 1; })()`);
    await vuelta(); const a = await foto(); await vuelta(); const b = await foto();
    await n.cierra(); borra(perfil);
    return { 'fugas: memoria total (MB de más)': (b.kb - a.kb) / 1024, 'fugas: proceso principal (MB de más)': (b.principal - a.principal) / 1024, 'fugas: procesos de más': b.procesos - a.procesos, 'fugas: heap de la interfaz (KB de más)': (b.heap - a.heap) / 1024, 'fugas: oyentes de más': b.oyentes - a.oyentes, 'fugas: nodos de más': b.nodos - a.nodos };
  }
};

(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); WEB = srv.address().port;
  const todo = new Map(CARPETAS.map((c) => [c, new Map()]));
  for (let rep = 0; rep < REPS; rep++) for (const parte of PARTES) {
    // Se alterna quién va primero, para repartir el ruido del equipo.
    for (const c of rep % 2 ? [...CARPETAS].reverse() : CARPETAS) {
      try { for (const [k, v] of Object.entries(await PARTE[parte](c))) { const m = todo.get(c); if (!m.has(k)) m.set(k, []); m.get(k).push(v); } }
      catch (e) { console.error('falló', parte, c, e.message); }
      console.error(`vuelta ${rep + 1}/${REPS} ${parte} ${path.basename(c)}`);
    }
  }
  const claves = [...new Set([...todo.values()].flatMap((m) => [...m.keys()]))];
  console.log('| Medida | ' + CARPETAS.map((c) => path.basename(c)).join(' | ') + ' |\n|---|' + '---|'.repeat(CARPETAS.length));
  for (const k of claves) console.log('| ' + k + ' | ' + CARPETAS.map((c) => { const v = todo.get(c).get(k); return v ? `${r1(mediana(v))} (${r1(Math.min(...v))}–${r1(Math.max(...v))})` : '—'; }).join(' | ') + ' |');
  srv.close(); process.exit(0);
})();
