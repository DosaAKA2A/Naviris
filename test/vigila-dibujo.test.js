// La ventana congelada se recupera sola (src/vigila-dibujo.js y src/renderer/dibujo.js).
// npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), { EventEmitter } = require('node:events');
const { monta, toca, ENTRE, TRAS_DESPERTAR, AUSENTE } = require('../src/vigila-dibujo');

const T = 1e9, bien = { ahora: T, visible: true };

test('solo se reinicia con la ventana a la vista y sin acabar de hacerlo ni de despertar', () => {
  assert.equal(toca(bien), true);
  assert.equal(toca({ ...bien, visible: false }), false);
  assert.equal(toca({ ...bien, minimizada: true }), false);
  assert.equal(toca({ ...bien, bloqueada: true }), false);
  assert.equal(toca({ ...bien, ultimo: T - ENTRE + 1 }), false);
  assert.equal(toca({ ...bien, ultimo: T - ENTRE }), true);
  assert.equal(toca({ ...bien, desperto: T - TRAS_DESPERTAR + 1 }), false);
});
test('sin nadie delante se hace una vez, no toda la noche', () => {
  const inactivo = AUSENTE * 5;
  assert.equal(toca({ ...bien, inactivo }), true);
  assert.equal(toca({ ...bien, inactivo, ultimo: T - ENTRE * 2 }), false);      // ya se hizo en esta ausencia
  assert.equal(toca({ ...bien, inactivo, ultimo: T - inactivo - 1 }), true);    // aquello fue antes de irse
});

function montado({ gpu = { type: 'GPU', pid: 77 }, compone = 'enabled', win = {} } = {}) {
  const s = { app: new EventEmitter(), ipc: new EventEmitter(), pm: new EventEmitter(), cerrados: [], avisos: [], ahora: T };
  s.app.getAppMetrics = () => [{ type: 'Browser', pid: 1 }, gpu].filter(Boolean);
  s.app.getGPUFeatureStatus = () => ({ gpu_compositing: s.compone || compone });
  s.pm.getSystemIdleTime = () => 0; s.pm.getSystemIdleState = () => 'active';
  const w = { isDestroyed: () => false, isVisible: () => true, isMinimized: () => false, ...win };
  monta({ app: s.app, ipcMain: s.ipc, soloUI: (f) => f, winOf: () => w, powerMonitor: s.pm, conGrafica: () => s.conGrafica !== false, avisa: (c, d) => s.avisos.push([c, d]), cierra: (p) => s.cerrados.push(p), reloj: () => s.ahora, luego: (f) => f() });
  return s;
}
test('cierra el proceso de la gráfica, avisa al volver y no insiste enseguida', () => {
  const s = montado();
  s.ipc.emit('ui:sin-dibujar', {});
  assert.deepEqual(s.cerrados, [77]);
  s.app.emit('child-process-gone', {}, { type: 'GPU', reason: 'killed' });
  assert.deepEqual(s.avisos, [['dibujo:vuelve', { sinGrafica: false }]]);
  s.ahora += 5000; s.ipc.emit('ui:sin-dibujar', {});
  assert.equal(s.cerrados.length, 1);
  s.ahora += ENTRE; s.ipc.emit('ui:sin-dibujar', {});
  assert.equal(s.cerrados.length, 2);
});
test('si se cae sola no molesta, salvo que el navegador se haya quedado sin la gráfica', () => {
  const s = montado();
  s.app.emit('child-process-gone', {}, { type: 'GPU', reason: 'crashed' });
  s.app.emit('child-process-gone', {}, { type: 'Utility', reason: 'crashed' });
  assert.equal(s.avisos.length, 0);
  s.compone = 'disabled_software';
  s.app.emit('child-process-gone', {}, { type: 'GPU', reason: 'crashed' });
  assert.deepEqual(s.avisos, [['dibujo:vuelve', { sinGrafica: true }]]);
  s.conGrafica = false;   // la tiene apagada en Ajustes: no hay nada que decir
  s.app.emit('child-process-gone', {}, { type: 'GPU', reason: 'crashed' });
  assert.equal(s.avisos.length, 1);
});
test('una ventana escondida, o recién despertado el equipo, no reinicia nada', () => {
  const s = montado({ win: { isVisible: () => false } });
  s.ipc.emit('ui:sin-dibujar', {});
  assert.equal(s.cerrados.length, 0);
  const d = montado();
  d.pm.emit('resume'); d.ahora += 10000; d.ipc.emit('ui:sin-dibujar', {});
  assert.equal(d.cerrados.length, 0);
});

// La mitad de la interfaz, con el reloj y los cuadros en la mano
function interfaz() {
  const c = { avisos: 0, cuadros: [], toasts: [] }; let turno, vuelve;
  const ctx = vm.createContext({ document: c.doc = { visibilityState: 'visible' }, IS_TOR: false, setInterval: (f) => { turno = f; }, requestAnimationFrame: (f) => c.cuadros.push(f), toast: (m, a) => c.toasts.push([m, a ? a.label : '']),
    window: { navirisApp: { sinDibujar: () => c.avisos++, onDibujoVuelve: (f) => { vuelve = f; }, restart: () => {} } } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'dibujo.js'), 'utf8'), ctx);
  c.turno = (n = 1) => { while (n--) turno(); }; c.pinta = () => { for (const f of c.cuadros.splice(0)) f(); }; c.vuelve = (d) => vuelve(d);
  return c;
}
test('la interfaz avisa al tercer turno sin cuadro, y nunca si se está dibujando', () => {
  const c = interfaz();
  for (let i = 0; i < 20; i++) { c.turno(); c.pinta(); }
  assert.equal(c.avisos, 0);
  c.turno(3); assert.equal(c.avisos, 0);
  c.turno(); assert.equal(c.avisos, 1);
  assert.equal(c.cuadros.length, 1);          // no acumula peticiones mientras está atascada
  c.turno(3); assert.equal(c.avisos, 2);      // sigue igual: lo repite, y main decide
  c.pinta(); c.turno(2); assert.equal(c.avisos, 2);
});
test('minimizada no cuenta, y al volver empieza de cero', () => {
  const c = interfaz();
  c.turno(3); c.doc.visibilityState = 'hidden'; c.turno(30);
  assert.equal(c.avisos, 0);
  c.doc.visibilityState = 'visible'; c.turno(3);
  assert.equal(c.avisos, 0);
});
test('dice en una frase lo que ha pasado', () => {
  const c = interfaz();
  c.vuelve({ sinGrafica: false }); c.vuelve({ sinGrafica: true });
  assert.match(c.toasts[0][0], /ha reiniciado/); assert.equal(c.toasts[0][1], '');
  assert.equal(c.toasts[1][1], 'Reiniciar');
});
