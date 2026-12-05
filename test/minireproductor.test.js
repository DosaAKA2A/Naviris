// El minireproductor elige el video entre TODOS los marcos de la pestaña (ver
// src/minireproductor.js). Aquí con marcos de mentira: cada uno contesta a
// MIDE con su medida y a SACA con lo que haría requestPictureInPicture.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { accion, MIDE, SACA, armados } = require('../src/minireproductor');

function marco(nombre, medida, { cuelga = false } = {}) {
  const f = {
    nombre, detached: false, flotando: !!medida?.flotando, volumen: 50, llamadas: [],
    executeJavaScript(codigo, gesto) {
      f.llamadas.push({ codigo, gesto });
      if (cuelga) return new Promise(() => {});
      if (codigo === MIDE) return Promise.resolve(medida && { ...medida, flotando: f.flotando });
      if (codigo === SACA) { f.flotando = true; return Promise.resolve('ok'); }
      if (/exitPictureInPicture/.test(codigo)) { const r = f.flotando ? 'salido' : 'nada'; f.flotando = false; return Promise.resolve(r); }
      if (/v\.volume = (\d+)/.test(codigo)) { f.volumen = Number(codigo.match(/v\.volume = (\d+)/)[1]); return Promise.resolve(f.flotando); }
      if (/Math\.round/.test(codigo)) return Promise.resolve(f.flotando ? f.volumen : null);
      return Promise.resolve(undefined);
    }
  };
  return f;
}
let ids = 0;
const pestana = (...marcos) => ({ id: ++ids, isDestroyed: () => false, mainFrame: { framesInSubtree: marcos } });

test('el video del iframe gana aunque arriba no haya ninguno (JKAnime)', async () => {
  const arriba = marco('arriba', { hay: false, area: 0 });
  const reproductor = marco('jkplayer', { hay: true, area: 565 * 318 });
  assert.equal(await accion(pestana(arriba, reproductor), 'alternar'), 'ok');
  const saca = reproductor.llamadas.find((l) => l.codigo === SACA);
  assert.ok(saca, 'se pide en el marco del reproductor');
  assert.equal(saca.gesto, true, 'con gesto de usuario');
  assert.ok(!arriba.llamadas.some((l) => l.codigo === SACA));
});

test('gana el video que más se ve; un iframe oculto (área 0) pierde', async () => {
  const oculto = marco('oculto', { hay: true, area: 0 });
  const chico = marco('chico', { hay: true, area: 300 * 150 });
  const grande = marco('grande', { hay: true, area: 1280 * 720 });
  await accion(pestana(oculto, grande, chico), 'alternar');
  assert.ok(grande.flotando && !chico.flotando && !oculto.flotando);
});

test('sin video listo se queda armado; otra pulsación lo cancela', async () => {
  const p = pestana(marco('a', { hay: false, area: 0 }), marco('b', null));
  assert.equal(await accion(p, 'alternar'), 'armado');
  assert.equal(await accion(p, 'alternar'), 'desarmado');
  assert.equal(armados.size, 0);
});

test('armado: en cuanto suena un video (aunque su marco aparezca después) lo saca', async () => {
  const arriba = marco('arriba', { hay: false, area: 0 });
  const p = pestana(arriba);
  assert.equal(await accion(p, 'alternar'), 'armado');
  await new Promise((r) => setTimeout(r, 900));
  // La persona le da al play: aparece el iframe del reproductor con el video sonando.
  const rep = marco('rep', { hay: true, listo: true, suena: true, area: 640 * 360 });
  p.mainFrame.framesInSubtree.push(rep);
  await new Promise((r) => setTimeout(r, 1600));
  assert.ok(rep.flotando, 'salió solo');
  assert.equal(rep.llamadas.find((l) => l.codigo === SACA).gesto, true);
  assert.equal(armados.size, 0, 'se soltó al conseguirlo');
});

test('armado: un video pausado o que no se ve no cuenta', async () => {
  const q = pestana(marco('a', { hay: false, area: 0 }));
  assert.equal(await accion(q, 'alternar'), 'armado');
  // listo: false para que la pulsación no lo hubiera sacado; aquí solo cuenta «suena»
  q.mainFrame.framesInSubtree.push(marco('callado', { hay: true, listo: false, suena: false, area: 1000 }));
  q.mainFrame.framesInSubtree.push(marco('oculto', { hay: true, listo: true, suena: true, area: 0 }));
  await new Promise((r) => setTimeout(r, 1600));
  assert.ok(!q.mainFrame.framesInSubtree.some((f) => f.flotando));
  assert.equal(armados.size, 1, 'sigue esperando');
  assert.equal(await accion(q, 'alternar'), 'desarmado');
});

test('si uno ya flota, alternar lo devuelve; activo, volumen y devolver hablan con ESE marco', async () => {
  const arriba = marco('arriba', { hay: false, area: 0 });
  const rep = marco('rep', { hay: true, area: 1000 });
  const p = pestana(arriba, rep);
  assert.equal(await accion(p, 'activo'), false);
  assert.equal(await accion(p, 'volumen'), null);
  await accion(p, 'alternar');
  assert.equal(await accion(p, 'activo'), true);
  assert.equal(await accion(p, 'volumen'), 50);
  assert.equal(await accion(p, 'volumen', 130), true);
  assert.equal(rep.volumen, 100, 'se recorta a 100');
  assert.equal(await accion(p, 'alternar'), 'salido');
  assert.equal(rep.flotando, false);
  await accion(p, 'alternar');
  assert.equal(await accion(p, 'devolver'), 'salido');
});

test('un marco colgado no deja esperando la pulsación', async () => {
  const t0 = Date.now();
  const rep = marco('rep', { hay: true, area: 1000 });
  assert.equal(await accion(pestana(marco('colgado', null, { cuelga: true }), rep), 'alternar'), 'ok');
  assert.ok(Date.now() - t0 < 3000);
});

test('los marcos que se están yendo no se tocan', async () => {
  const ido = marco('ido', { hay: true, area: 99999 });
  ido.detached = true;
  const rep = marco('rep', { hay: true, area: 10 });
  await accion(pestana(ido, rep), 'alternar');
  assert.equal(ido.llamadas.length, 0);
  assert.ok(rep.flotando);
});

test('uno ya cargado gana a uno más grande sin cargar', async () => {
  const frio = marco('frio', { hay: true, listo: false, area: 1280 * 720 });
  const suena = marco('suena', { hay: true, listo: true, area: 400 * 225 });
  await accion(pestana(frio, suena), 'alternar');
  assert.ok(suena.flotando && !frio.flotando);
});
