/* ¿El mapa dice la verdad? Elige cada país como lo haría la ventana con Tor y después
   pregunta otra vez desde fuera, por caminos nuevos. Para pasarla antes de publicar o si
   alguien dice que un país no es el que pone. Necesita internet; tarda unos dos minutos.
     node test/tor/paises.js            todos
     node test/tor/paises.js jp it hk   solo esos
   Sale con 1 si algún país que se queda puesto no es el que dice. */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const instala = require('../../src/tor/instala');
const { Tor } = require('../../src/tor/proceso');
const { ofrece } = require('../../src/tor/paises');
const { desdeDonde } = require('../../src/tor/comprueba');

const CASA = path.join(os.tmpdir(), 'naviris-tor-prueba'), A_LA_VEZ = 4;
const baja = async (u, f, avisa) => { const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); avisa(1); };
const nombre = new Intl.DisplayNames(['es'], { type: 'region' });

(async () => {
  const programa = await instala.prepara({ base: CASA, descarga: baja }), pedidos = process.argv.slice(2), filas = [];
  let cola = null, primera = null;
  await Promise.all([...Array(A_LA_VEZ)].map(async (_, i) => {
    const tor = new Tor({ programa, datos: path.join(CASA, 'paises-' + i) });
    await tor.arranca();
    primera ||= tor.paises().then((l) => { cola = (pedidos.length ? l.filter((p) => pedidos.includes(p.pais)) : ofrece(l)); });
    await primera;
    for (let p; (p = cola.shift());) {
      const t0 = Date.now(); let r;
      try { const c = await tor.ponPais(p.pais); r = c.comprobado ? `usa ${tor.salidasPais.length} comprobados` : 'sin comprobar'; } catch (e) { r = e.motivo === 'no-coincide' ? 'NO se ofrece: se ve desde ' + nombre.of(e.ven.toUpperCase()) : e.motivo === 'no-contesta' ? 'NO se ofrece: no contesta' : 'fallo: ' + e.message; }
      const ms = Date.now() - t0, puesto = tor.pais === p.pais;
      const despues = puesto ? (await Promise.all([...Array(8)].map((_x, k) => desdeDonde(tor.puertoSocks, 'otra|' + p.pais + k + t0)))).filter(Boolean) : [];
      filas.push({ ...p, r, ms, puesto, despues, mal: despues.some((x) => x !== p.pais) });
      if (tor.pais) await tor.ponPais(null);
    }
    await tor.para();
  }));
  filas.sort((a, b) => b.parte - a.parte);
  for (const f of filas) console.log((f.mal ? '✖ ' : '  ') + nombre.of(f.pais.toUpperCase()).padEnd(26), String(f.salidas).padStart(5), 'serv.', (f.ms / 1000).toFixed(1).padStart(5) + ' s', ' ' + f.r.padEnd(34), f.despues.join(' '));
  const mal = filas.filter((f) => f.mal), puestos = filas.filter((f) => f.puesto);
  console.log(`${puestos.length} países de verdad, ${filas.length - puestos.length} que no se ofrecen, ${mal.length} que mienten`);
  console.log('Para NO_COINCIDEN (src/tor/paises.js):', filas.filter((f) => /se ve desde/.test(f.r)).map((f) => `'${f.pais}'`).join(', ') || 'ninguno');
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.error('FALLO', e.message); process.exit(1); });
