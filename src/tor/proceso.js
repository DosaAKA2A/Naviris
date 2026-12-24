/* ===== El programa de Tor (2026-12-24) =====
   Arranca tor.exe oculto y habla con él por su puerto de control. El método es el
   de Brave: UN solo proceso, puertos al azar solo en 127.0.0.1, y atado a Naviris
   (`__OwningControllerProcess` + TAKEOWNERSHIP): si Naviris se cierra o se cae,
   Tor se va con él y no queda nada corriendo.

   Es solo cliente (`ClientOnly`): por aquí no navega nadie más.

   La carpeta de datos se conserva entre arranques: guarda la lista pública de
   servidores de Tor y los de entrada elegidos, y con ella la segunda vez conecta
   en un par de segundos en vez de descargarlo todo. No guarda qué se ha visitado.
   El archivo `state` sí apunta a qué hora se usó: se borra lo de las horas al
   parar (ver limpiaEstado), sin perder los servidores de entrada; Brave borra el
   archivo entero, y estrenar servidores de entrada cada vez resta privacidad.

   Sin Electron: se prueba aparte (test/tor-proceso.test.js). */
'use strict';
const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { desdeDonde, decide } = require('./comprueba');

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/* La contraseña del puerto de control, en el formato que Tor pide en su línea de
   órdenes (S2K de OpenPGP): así no hay que dejar un archivo con la clave. */
function clavePicada(clave, sal = crypto.randomBytes(8)) {
  const indicador = 96, total = (16 + (indicador & 15)) << ((indicador >> 4) + 6);
  const trozo = Buffer.concat([sal, Buffer.from(clave, 'utf8')]);
  const todo = Buffer.alloc(total);
  for (let i = 0; i < total; i += trozo.length) trozo.copy(todo, i);
  return '16:' + Buffer.concat([sal, Buffer.from([indicador]), crypto.createHash('sha1').update(todo).digest()]).toString('hex').toUpperCase();
}

/* Lector del puerto de control. Las respuestas son líneas «250-…», «250+…» (con un
   bloque de datos que acaba en un punto) y «250 …» la última; los avisos, «650…». */
function creaLector({ respuesta, aviso }) {
  let resto = '', lineas = [], bloque = null;
  const cierra = (codigo) => { const l = lineas; lineas = []; (codigo === '650' ? aviso : respuesta)({ codigo, lineas: l }); };
  return (texto) => {
    resto += texto;
    let i;
    while ((i = resto.indexOf('\r\n')) >= 0) {
      const linea = resto.slice(0, i); resto = resto.slice(i + 2);
      if (bloque) {
        if (linea === '.') { lineas.push({ texto: bloque.texto, datos: bloque.datos.join('\n') }); bloque = null; }
        else bloque.datos.push(linea.startsWith('..') ? linea.slice(1) : linea);
        continue;
      }
      const codigo = linea.slice(0, 3), sep = linea[3], cuerpo = linea.slice(4);
      if (sep === '+') { bloque = { texto: cuerpo, datos: [] }; continue; }
      lineas.push({ texto: cuerpo });
      if (sep !== '-') cierra(codigo);
    }
  };
}

// «PROGRESS=45 TAG=x SUMMARY="Loading…"» → { PROGRESS: '45', … }
function campos(texto) {
  const o = {};
  for (const m of String(texto).matchAll(/([A-Za-z_]+)=("(?:[^"\\]|\\.)*"|\S*)/g)) o[m[1]] = m[2].startsWith('"') ? m[2].slice(1, -1).replace(/\\(.)/g, '$1') : m[2];
  return o;
}

/* Estados: parado → arrancando (con `progreso` 0-100) → listo; o error, con `motivo`:
   'no-arranca' | 'sin-red' (no avanza) | 'caido'. Avisa con el evento 'estado'. */
class Tor extends EventEmitter {
  constructor({ programa, datos, plazo = 90000, permite = () => {} }) {
    super();
    Object.assign(this, { programa, datos, plazo, permite,   // permite(puerto): ver cierraNode en modo.js
      estado: 'parado', progreso: 0, motivo: null, puertoSocks: 0, pais: null, salidasPais: null, comprobado: null, sinRed: false });
    this.caminos = new Map();   // id de circuito -> huella del último servidor (la salida)
    this.salidas = new Map();   // web -> huella de la salida que usa ahora
  }

  _pon(estado, extra = {}) {
    Object.assign(this, { estado, motivo: null }, extra);
    this.emit('estado', { estado, progreso: this.progreso, motivo: this.motivo });
  }

  /* Las rutas van relativas a la carpeta del programa, que es donde arranca: tor.exe no entiende
     las letras que no son del alfabeto del sistema, y con un usuario de Windows llamado Дмитрий
     o 田中 no arrancaba nunca (2026-12-24). */
  argumentos(claveHash) {
    const de = (f) => path.relative(this.programa, f) || '.', datos = (n = '') => de(path.join(this.datos, n));
    return [
      '--ignore-missing-torrc', '-f', datos('sin-torrc'), '--defaults-torrc', datos('sin-torrc'),
      '--DataDirectory', datos(),
      '--GeoIPFile', 'geoip', '--GeoIPv6File', 'geoip6',
      '--ClientOnly', '1', '--AvoidDiskWrites', '1', '--SafeLogging', '1',
      '--DormantCanceledByStartup', '1',
      // Un camino por usuario de SOCKS (uno por web, ver puente.js), que no cambia de IP mientras se usa.
      '--SocksPort', '127.0.0.1:auto IsolateSOCKSAuth KeepAliveIsolateSOCKSAuth',
      '--ControlPort', '127.0.0.1:auto', '--ControlPortWriteToFile', datos('control'),
      '--HashedControlPassword', claveHash,
      '--__OwningControllerProcess', String(process.pid),
      '--Log', 'notice stdout'
    ];
  }

  // Resuelve cuando ya se puede navegar. Si ya está arrancando o listo, espera al mismo.
  arranca() {
    if (this.promesa) return this.promesa;
    this.promesa = this._arranca().catch((e) => { this.promesa = null; throw e; });
    return this.promesa;
  }

  async _arranca() {
    this.parando = false; this.progreso = 0; this.pendientes = [];
    this._pon('arrancando');
    const clave = crypto.randomBytes(24).toString('hex'), archivoPuerto = path.join(this.datos, 'control');
    await fs.promises.mkdir(this.datos, { recursive: true });
    await fs.promises.rm(archivoPuerto, { force: true });
    const exe = path.join(this.programa, process.platform === 'win32' ? 'tor.exe' : 'tor');
    const proc = this.proc = spawn(exe, this.argumentos(clavePicada(clave)), { cwd: this.programa, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let fallo = null; this.registro = [];
    const apunta = (b) => { for (const l of String(b).split(/\r?\n/)) if (l) { this.registro.push(l); if (this.registro.length > 200) this.registro.shift(); } };
    proc.stdout.on('data', apunta); proc.stderr.on('data', apunta);
    proc.once('error', (e) => { fallo = e; });
    proc.once('exit', (codigo) => { fallo = fallo || new Error('Tor se cerró (' + codigo + ')'); this._salio(proc); });
    const mata = (motivo, texto) => { this.parando = true; try { proc.kill(); } catch { /* ya no está */ } this._pon('error', { motivo }); throw new Error(texto); };
    // El puerto de control lo elige Tor y lo deja escrito en el archivo.
    let puerto = 0;
    for (let i = 0; i < 200 && !puerto && !fallo; i++) {
      const m = String(await fs.promises.readFile(archivoPuerto, 'utf8').catch(() => '')).match(/PORT=127\.0\.0\.1:(\d+)/);
      if (m) puerto = Number(m[1]); else await espera(50);
    }
    if (!puerto) mata('no-arranca', 'Tor no arranca: ' + ((fallo && fallo.message) || 'sin puerto de control'));
    try {
      this.permite(puerto);
      await this._conecta(puerto);
      await this.orden('AUTHENTICATE "' + clave + '"');
      await this.orden('TAKEOWNERSHIP');
      await this.orden('SETEVENTS STATUS_CLIENT CIRC STREAM');
      if (this.pais) await this._ponPais(this.pais, this.salidasPais);
      const socks = (await this.info('net/listeners/socks'))['net/listeners/socks'] || '';
      this.puertoSocks = Number((socks.match(/127\.0\.0\.1:(\d+)/) || [])[1]) || 0;
      if (!this.puertoSocks) throw new Error('sin puerto SOCKS');
      this.permite(this.puertoSocks);
      this._arranque((await this.info('status/bootstrap-phase'))['status/bootstrap-phase']);
    } catch (e) { mata('no-arranca', 'Tor no contesta: ' + e.message); }
    fs.promises.rm(archivoPuerto, { force: true }).catch(() => { /* se borra al arrancar otra vez */ });
    // Listo con el 100 %. Si pasa `plazo` sin avanzar NADA, no hay red o la bloquean.
    let visto = this.progreso, desde = Date.now();
    while (this.estado !== 'listo') {
      if (fallo || this.parando) { if (this.estado !== 'parado') this._pon('error', { motivo: 'caido' }); throw fallo || new Error('parado'); }
      if (this.progreso !== visto) { visto = this.progreso; desde = Date.now(); }
      if (Date.now() - desde > this.plazo) mata('sin-red', 'Tor no consigue conectar (' + this.progreso + ' %)');
      await espera(50);
    }
    return this.puertoSocks;
  }

  _conecta(puerto) {
    return new Promise((bien, mal) => {
      const s = this.control = net.connect(puerto, '127.0.0.1', () => { s.setNoDelay(true); bien(); });
      s.setEncoding('utf8');
      s.once('error', mal);
      s.on('error', () => { /* Tor se ha ido: lo cuenta 'exit' */ });
      s.on('close', () => { for (const p of this.pendientes.splice(0)) p.mal(new Error('Tor cerró el control')); });
      s.on('data', creaLector({
        respuesta: (r) => { const p = this.pendientes.shift(); if (p) (/^2/.test(r.codigo) ? p.bien(r) : p.mal(new Error(r.codigo + ' ' + (r.lineas[0] || {}).texto))); },
        aviso: (r) => { for (const l of r.lineas) try { this._aviso(l.texto); } catch { /* un aviso raro no tumba nada */ } }
      }));
    });
  }

  orden(texto) {
    if (/[\r\n]/.test(texto)) return Promise.reject(new Error('orden no válida'));
    return new Promise((bien, mal) => {
      if (!this.control || this.control.destroyed) return mal(new Error('Tor no está en marcha'));
      this.pendientes.push({ bien, mal });
      this.control.write(texto + '\r\n');
    });
  }

  // GETINFO de una o varias claves → { clave: valor }
  async info(...claves) {
    const r = await this.orden('GETINFO ' + claves.join(' ')), o = {};
    for (const l of r.lineas) { const i = l.texto.indexOf('='); if (i > 0) o[l.texto.slice(0, i)] = l.datos !== undefined ? l.datos : l.texto.slice(i + 1); }
    return o;
  }

  _arranque(texto) {
    const c = campos(texto || '');
    if (c.PROGRESS === undefined) return;
    this.progreso = Math.max(this.progreso, Number(c.PROGRESS) || 0);
    if (this.progreso >= 100) { if (this.estado !== 'listo') this._pon('listo'); }
    else if (this.estado === 'arrancando') this._pon('arrancando');
  }

  _aviso(t) {
    if (t.startsWith('STATUS_CLIENT') && / BOOTSTRAP /.test(t)) return this._arranque(t);
    let m = t.match(/^CIRC (\d+) (\w+)(?: (\$\S+))?/);
    if (m) {
      this._red(m[2]);
      if (m[2] === 'BUILT' || m[2] === 'EXTENDED') { const h = (m[3] || '').split(',').pop().match(/^\$([0-9A-F]{40})/); if (h) this.caminos.set(m[1], h[1]); }
      else if (m[2] === 'CLOSED' || m[2] === 'FAILED') { this.caminos.delete(m[1]); if (m[1] === this.rutaId) { this.rutaId = null; this.emit('ruta'); } }
      return;
    }
    // Por qué camino sale cada web (el usuario de SOCKS es la web, ver puente.js).
    m = t.match(/^STREAM \d+ SUCCEEDED (\d+) /);
    if (m && this.caminos.has(m[1])) {
      const web = campos(t).SOCKS_USERNAME;
      if (!web) return;
      const antes = this.salidas.get(web), ahora = this.caminos.get(m[1]);
      this.salidas.delete(web); this.salidas.set(web, ahora);
      if (this.salidas.size > 300) this.salidas.delete(this.salidas.keys().next().value);
      if (antes !== ahora) this.emit('salida', web);
    }
  }

  /* ¿Hay internet? Tor no avisa cuando se va (el equipo que despierta, el router sin línea): sigue
     «listo» y falla sin parar. Si lleva 6 segundos sin conseguir ningún camino y en ese rato no le
     llega ni un byte, se dice; en cuanto consigue uno, vuelve. (Sin wifi ni cable lo dice antes
     la propia interfaz, con navigator.onLine.) */
  _red(que) {
    const calla = () => { clearTimeout(this.relojRed); this.relojRed = null; };
    if (que === 'BUILT') { calla(); if (this.sinRed) { this.sinRed = false; this._pon(this.estado); } return; }
    if (que !== 'FAILED' || this.relojRed || this.sinRed || this.estado !== 'listo') return;
    const leido = async () => (await this.info('traffic/read'))['traffic/read'];
    this.relojRed = setTimeout(async () => {
      const mio = this.relojRed;
      try { const a = await leido(); await espera(2500); if (a !== await leido()) { if (this.relojRed === mio) this.relojRed = null; return; } } catch { return; }
      if (this.relojRed !== mio || this.estado !== 'listo') return;
      this.relojRed = null; this.sinRed = true; this._pon('listo');
    }, 6000);
    this.relojRed.unref?.();
  }

  // { ip, pais } del servidor por el que sale esa web, o null si aún no se sabe.
  async salidaDe(web) {
    const huella = this.salidas.get(web);
    if (!huella || this.estado !== 'listo') return null;
    try { return await this._donde(huella); } catch { return null; }
  }
  // { ip, pais } de un servidor por su huella, con la lista y la tabla de países que ya tiene Tor.
  async _donde(huella) {
    const ns = (await this.info('ns/id/' + huella))['ns/id/' + huella] || '';
    const ip = ((ns.match(/^r (?:\S+ ){5}(\d+\.\d+\.\d+\.\d+) /m)) || [])[1];
    if (!ip) return null;
    const pais = (await this.info('ip-to-country/' + ip))['ip-to-country/' + ip] || '';
    return { ip, pais: /^[a-z]{2}$/.test(pais) ? pais : '' };
  }
  /* Los tres saltos de un camino que ahora mismo está abierto, para enseñarlos en el inicio:
     { id, saltos: ['se', 'ro', 'de'] }, o null. El mismo mientras siga abierto (si se cierra,
     'ruta'). Con un país elegido, uno que salga por él; en automático, ninguno que salga por un
     país de `salta`: los que no se ven donde dicen (paises.js). */
  async ruta(salta = new Set()) {
    if (this.estado !== 'listo' || this.cambio) return null;
    try {
      const lista = caminosWeb((await this.info('circuit-status'))['circuit-status']).sort((a, b) => (b.id === this.rutaId) - (a.id === this.rutaId));
      for (const c of lista.slice(0, 12)) {
        const saltos = []; for (const h of c.huellas) saltos.push(((await this._donde(h)) || {}).pais || '');
        if (saltos.every(Boolean) && (this.pais ? saltos[2] === this.pais : !salta.has(saltos[2]))) { this.rutaId = c.id; return { id: c.id, saltos }; }
      }
    } catch { /* Tor se ha ido */ }
    this.rutaId = null; return null;
  }

  /* Los países por los que de verdad se puede salir ahora mismo, de más a menos
     capacidad: [{ pais, salidas, parte }]. Sale de la lista de servidores que Tor
     ya tiene; no se pregunta a nadie. */
  async paises() {
    const cuenta = new Map(); let total = 0;
    for (const s of await this._salidas()) {
      total += s.peso;
      if (!s.pais) continue;
      const c = cuenta.get(s.pais) || { pais: s.pais, salidas: 0, peso: 0 };
      c.salidas++; c.peso += s.peso; cuenta.set(s.pais, c);
    }
    return [...cuenta.values()].map((c) => ({ pais: c.pais, salidas: c.salidas, parte: c.peso / (total || 1) })).sort((a, b) => b.parte - a.parte);
  }
  // [{ salida, peso }] de un país.
  async salidasDe(pais) { return (await this._salidas()).filter((s) => s.pais === pais); }
  // Todos los servidores de salida: [{ salida (huella), ip, peso, pais }]. Se lee como mucho cada diez minutos.
  async _salidas() {
    if (this.leidas && Date.now() - this.leidas.ts < 600000) return this.leidas.lista;
    const lista = [];
    let ip = null, salida = null, sirve = false;
    for (const l of ((await this.info('ns/all'))['ns/all'] || '').split('\n')) {
      if (l.startsWith('r ')) { const p = l.split(' '); ip = p[6]; salida = Buffer.from(p[2], 'base64').toString('hex').toUpperCase(); sirve = false; }
      else if (l.startsWith('s ')) { const f = l.split(' '); sirve = f.includes('Exit') && !f.includes('BadExit') && f.includes('Running') && f.includes('Valid'); if (sirve) lista.push({ salida, ip, peso: 1, pais: '' }); }
      else if (sirve && l.startsWith('w ')) lista[lista.length - 1].peso = Number((l.match(/Bandwidth=(\d+)/) || [])[1]) || 1;
    }
    for (let i = 0; i < lista.length; i += 200) {
      const trozo = lista.slice(i, i + 200), r = await this.info(...new Set(trozo.map((s) => 'ip-to-country/' + s.ip)));
      for (const s of trozo) { const p = r['ip-to-country/' + s.ip]; if (/^[a-z]{2}$/.test(p || '')) s.pais = p; }
    }
    if (lista.length) this.leidas = { ts: Date.now(), lista };
    return lista;
  }
  // Un nombre inventado que lleva a `host` por un servidor concreto (google.js).
  apoda(apodo, host, salida) {
    if (!/^[a-z0-9.-]+$/i.test(apodo + host) || !/^[0-9A-F]{40}$/.test(salida)) return Promise.reject(new Error('apodo no válido'));
    return this.orden(`MAPADDRESS ${apodo}=${host}.${salida}.exit`);
  }

  /* Salir por un país ('de') o por donde elija Tor (null). Con un país puesto se apagan
     los caminos dobles (Conflux): Tor los rehace con la salida que tenían, y después de
     pasar de Alemania a Estados Unidos una conexión de cada ocho seguía saliendo por
     Alemania (medido; sin ellos, 32 de 32 bien). Se pierde algo de velocidad.
     Mientras cambia no sale nadie (`puerto` espera): se tiran todos los caminos y se
     aguarda al primero nuevo. */
  _ponPais(pais, salidas = null) {
    if (!pais) return this.orden('RESETCONF ExitNodes StrictNodes ConfluxEnabled');
    return this.orden(`SETCONF ExitNodes=${salidas ? salidas.map((h) => '$' + h).join(',') : '{' + pais + '}'} StrictNodes=1 ConfluxEnabled=0`);
  }
  // Aplica la salida pedida: fuera los caminos de antes, y se espera al primero nuevo.
  async _estrena(pais, salidas) {
    await this._ponPais(pais, salidas);
    const caminos = async () => String((await this.info('circuit-status'))['circuit-status'] || '').split('\n').filter(Boolean);
    for (const c of await caminos()) await this.orden('CLOSECIRCUIT ' + c.split(' ')[0]).catch(() => { /* ya se había cerrado */ });
    this.salidas.clear();   // sin NEWNYM: Tor lo retrasa si se repite, y cambiaría la IP a mitad de una visita
    for (let i = 0; i < 80 && this.estado === 'listo'; i++) { if ((await caminos()).some((c) => / BUILT .*PURPOSE=(GENERAL|CONFLUX_LINKED)/.test(c))) break; await espera(50); }
  }
  // Desde dónde ven las webs unas cuantas salidas (comprueba.js). Acaba en cuanto hay bastantes.
  async _muestras(pais) {
    // Donde hay muchos servidores se prueban más, para repartir después entre más.
    const hay = ((await this.paises()).find((p) => p.pais === pais) || {}).salidas || 0, cuantas = hay >= 40 ? 26 : 12;
    const r = [], t0 = Date.now(); let quedan = cuantas;
    for (let i = 0; i < cuantas; i++) {
      const usuario = 'comprueba|' + crypto.randomBytes(8).toString('hex');
      desdeDonde(this.puertoSocks, usuario).then((ve) => { r.push({ salida: this.salidas.get(usuario), ve }); this.salidas.delete(usuario); }, () => { /* no contestó */ }).finally(() => { quedan--; });
    }
    // Basta con que contesten más de la mitad; y si van lentas, con que a los 4,5 s haya unas cuantas buenas.
    const basta = () => { const ms = Date.now() - t0; return (ms > 1500 && r.filter((x) => x.ve).length >= cuantas * .6) || (ms > 4500 && r.filter((x) => x.ve === pais && x.salida).length >= 4); };
    while (quedan && Date.now() - t0 < 10500 && !basta()) await espera(40);
    return r;
  }
  /* Devuelve { comprobado } si se queda puesto. Si no, vuelve a lo de antes y falla con
     `motivo`: 'no-coincide' (y `ven`, el país donde se ven) o 'no-contesta'. */
  // De uno en uno: con dos cambios a la vez, uno pisaba al otro y se salía por un país distinto del que ponía.
  ponPais(pais) {
    if (pais !== null && !/^[a-z]{2}$/.test(pais || '')) return Promise.reject(new Error('país no válido'));
    const v = (this.turno || Promise.resolve()).then(() => this._cambiaPais(pais));
    this.turno = v.catch(() => {});
    return v;
  }
  async _cambiaPais(pais) {
    const antes = { pais: this.pais, salidas: this.salidasPais, comprobado: this.comprobado };
    Object.assign(this, { pais, salidasPais: null, comprobado: null });
    if (this.estado !== 'listo') return { comprobado: null };      // al arrancar ya se pone solo
    let suelta; this.cambio = new Promise((r) => { suelta = r; });
    const vuelve = async (motivo, extra = {}) => { Object.assign(this, { pais: antes.pais, salidasPais: antes.salidas, comprobado: antes.comprobado }); await this._estrena(antes.pais, antes.salidas); throw Object.assign(new Error(motivo), { motivo, ...extra }); };
    try {
      await this._estrena(pais, null);
      if (!pais) return { comprobado: null };
      const d = decide(pais, await this._muestras(pais));
      if (d.que === 'no') await vuelve('no-coincide', { ven: d.ven });
      if (d.que === 'nadie') {
        // ¿Falla el país o el servicio que lo dice? Se pregunta por el camino de antes.
        await this._estrena(antes.pais, antes.salidas);
        if (await desdeDonde(this.puertoSocks, 'comprueba|' + crypto.randomBytes(8).toString('hex'))) await vuelve('no-contesta');
        await this._estrena(pais, null);
        return { comprobado: false };
      }
      this.salidasPais = d.buenas; await this._estrena(pais, d.buenas);
      this.comprobado = true;
      return { comprobado: true, servidores: d.buenas.length };
    } finally { this.cambio = null; suelta(); }
  }
  // El puerto SOCKS cuando de verdad se puede salir: conectado y sin un cambio de país a medias.
  async puerto() {
    if (!this.promesa) throw new Error('Tor no está en marcha');
    await this.promesa;
    while (this.cambio) await this.cambio;
    if (!this.puertoSocks) throw new Error('Tor no está en marcha');
    return this.puertoSocks;
  }

  _salio(proc) {
    if (this.proc !== proc) return;
    this.proc = null; this.promesa = null; this.puertoSocks = 0; this.leidas = null; this.rutaId = null;
    this.caminos.clear(); this.salidas.clear(); clearTimeout(this.relojRed); this.relojRed = null; this.sinRed = false;
    if (this.control) this.control.destroy();
    const era = this.estado;
    if (this.parando) { if (era !== 'error') this._pon('parado'); }
    else if (era === 'listo') this._pon('error', { motivo: 'caido' });
    this.emit('fin');
  }

  // Cierra Tor y espera a que se haya ido (como mucho `ms`).
  async para(ms = 3000) {
    const proc = this.proc;
    this.parando = true;
    if (!proc) { if (this.estado !== 'parado') this._pon('parado'); return; }
    const fin = new Promise((r) => proc.once('exit', r));
    this.orden('SIGNAL HALT').catch(() => { /* se cierra antes de contestar */ });
    await Promise.race([fin, espera(ms)]);
    if (proc.exitCode === null) { try { proc.kill(); } catch { /* ya no está */ } await Promise.race([fin, espera(1000)]); }
    this._pon('parado');
    await limpiaEstado(this.datos);
  }
}

// De lo que contesta `circuit-status`, los caminos abiertos que llevan a una web: tres saltos y nada interno.
function caminosWeb(texto) {
  const r = [];
  for (const l of String(texto || '').split('\n')) {
    const m = l.match(/^(\d+) BUILT (\$\S+) /);
    if (!m || !/ PURPOSE=(GENERAL|CONFLUX_LINKED)\b/.test(l) || /IS_INTERNAL/.test(l)) continue;
    const huellas = m[2].split(',').map((h) => h.slice(1, 41));
    if (huellas.length === 3 && huellas.every((h) => /^[0-9A-F]{40}$/.test(h))) r.push({ id: m[1], huellas });
  }
  return r;
}

/* `state` guarda los servidores de entrada (que conviene conservar) y también a qué
   hora se usó Tor y cuánto tardó en abrir caminos. Se deja solo lo primero. */
async function limpiaEstado(datos) {
  const f = path.join(datos, 'state');
  try {
    const t = await fs.promises.readFile(f, 'utf8');
    await fs.promises.writeFile(f, t.split(/\r?\n/).filter((l) => !/^(# Tor state file last generated|LastWritten|BWHistory|TotalBuildTimes|CircuitBuildTime|CircuitBuildAbandoned|MinutesSinceUserActivity|Dormant|LastRotated)/.test(l)).join('\n'));
  } catch { /* no hay nada que limpiar */ }
}

module.exports = { Tor, clavePicada, creaLector, campos, caminosWeb, limpiaEstado };
