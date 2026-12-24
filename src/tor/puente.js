/* ===== El puente entre Naviris y Tor (2026-12-24) =====
   Un proxy SOCKS5 mínimo en 127.0.0.1 por el que pasa TODO lo de la ventana con Tor.
   Chromium habla con él y él con Tor. Está en medio por cinco motivos:

   1. NADA SALE SIN TOR. La sesión apunta aquí desde antes de abrir la pestaña y no
      cambia nunca: mientras Tor conecta, las peticiones esperan; si Tor se cae, se
      cortan. No hay ningún caso en que Chromium se quede sin proxy y salga directo.
   2. NADA SALE SIN CIFRAR. El último servidor de Tor es de un desconocido y ve lo que
      no vaya cifrado. Lo primero que mande la página tiene que ser un saludo TLS; si no
      lo es, se corta (las direcciones .onion no salen de Tor: van cifradas siempre).
   3. UN CAMINO POR PESTAÑA Y POR WEB, como Brave y Tor Browser. Tor usa un camino (y
      una salida) distinto por cada usuario de SOCKS; aquí el usuario es «web|canal».
      Cada pestaña nueva tiene su CANAL (su puerto y su sesión, ver sesiones.js): así se
      sabe de quién es cada conexión sin adivinar. Dentro de una pestaña, la web se
      apunta al pedir (`apunta`, desde onBeforeRequest) y se mira al conectar.
      (Brave lo hace cambiando Chromium. Con una sola sesión para todas, dos pestañas
      que pedían el mismo servidor a la vez se mezclaban: medido, y por eso los canales.)
   4. UN VIAJE MENOS por conexión. A Chromium se le dice «conectado» al momento, y su
      saludo TLS viaja pegado a la petición (Tor lo admite: es lo que hace Tor Browser).
      Medido: 248 ms en vez de 336 hasta tener la conexión segura.
   5. La red de casa no existe: ni localhost, ni 192.168.x.x, ni nombres sin punto.

   Sin Electron: se prueba aparte (test/tor-puente.test.js). */
'use strict';
const crypto = require('node:crypto');
const net = require('node:net');

const RESPUESTA = (codigo) => Buffer.from([5, codigo, 0, 1, 0, 0, 0, 0, 0, 0]);
const BIEN = 0, NO_PERMITIDO = 2, NO_LLEGA = 4;
const ESPERA_ELEGIDA = 5000, VECES = 3;   // con un servidor elegido (google.js)

// Lo que no se pide nunca por aquí: el propio equipo y la red de casa.
function esDeCasa(host) {
  const h = String(host).toLowerCase().replace(/\.$/, '');
  if (net.isIPv4(h)) {
    const [a, b] = h.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || a >= 224;
  }
  if (net.isIPv6(h)) return /^(::1?$|f[cd]|fe[89ab]|ff|::ffff:)/.test(h);
  return !h.includes('.') || /\.(localhost|local|lan|internal|intranet|home|corp|private|home\.arpa)$/.test(h);
}

/* `puertoTor()` → promesa con el puerto SOCKS de Tor cuando ya se puede navegar (o
   error). `webDe(host)` → la web a la que se le apunta un servidor sin dueño conocido.
   `permite(puerto)`/`quita(puerto)`: aviso de los puertos propios (ver cierraNode). */
class Puente {
  // nombre(canal, web, host): lo que se le pide a Tor; alFallar(canal, nombre): no contestó (google.js)
  constructor({ puertoTor, webDe = (h) => h, plazo = 60000, nombre = null, alFallar = () => {}, esperaElegida = ESPERA_ELEGIDA }) {
    Object.assign(this, { puertoTor, webDe, plazo, nombre, alFallar, esperaElegida });
    this.canales = new Map();      // id -> { servidor, puerto, duenos }
    this.claves = new Map();       // 'web|canal' -> contraseña de SOCKS: cambiarla es estrenar camino
    this.fallos = new Map();       // host -> { codigo, ts }: por qué no se llegó, para la página de error
    this.conexiones = new Set();
    this.sinCifrar = 0;
  }

  // El puerto del canal `id` (lo abre si hace falta).
  async canal(id) {
    if (!this.canales.has(id)) {
      const c = { id, puerto: 0, duenos: new Map(), servidor: null };
      c.servidor = net.createServer({ allowHalfOpen: true, noDelay: true }, (s) => this._atiende(c, s));
      c.abre = new Promise((bien, mal) => { c.servidor.once('error', mal); c.servidor.listen(0, '127.0.0.1', () => { c.puerto = c.servidor.address().port; bien(c.puerto); }); });
      c.abre.catch(() => this.canales.delete(id));
      this.canales.set(id, c);
    }
    return this.canales.get(id).abre;
  }
  cierraCanal(id) {
    const c = this.canales.get(id);
    if (!c) return;
    this.canales.delete(id);
    c.servidor.close();
    this.corta((x) => x.canal === c);
    for (const k of [...this.claves.keys()]) if (k.endsWith('|' + id)) this.claves.delete(k);
  }
  cierra() { for (const id of [...this.canales.keys()]) this.cierraCanal(id); }
  corta(cuales = () => true) { for (const c of [...this.conexiones]) if (cuales(c)) c.corta(); }

  // En el canal `id`, la pestaña que está en `web` va a pedir algo a `host`.
  apunta(id, host, puerto, web) {
    const c = this.canales.get(id);
    if (!c) return;
    const k = String(host).toLowerCase() + ':' + puerto;
    c.duenos.delete(k); c.duenos.set(k, web);
    if (c.duenos.size > 2000) c.duenos.delete(c.duenos.keys().next().value);
  }
  _clave(quien) {
    if (!this.claves.has(quien)) { this.claves.set(quien, crypto.randomBytes(12).toString('hex')); if (this.claves.size > 4000) this.claves.delete(this.claves.keys().next().value); }
    return this.claves.get(quien);
  }
  // Otro camino para esa web en esa pestaña: conexiones nuevas, IP nueva.
  nuevoCamino(id, web) { const q = web + '|' + id; this.claves.delete(q); this.corta((c) => c.quien === q); }
  // Todos los caminos de cero (al cambiar de país).
  nuevosCaminos() { this.claves.clear(); this.fallos.clear(); this.corta(); }
  falloDe(host) { const f = this.fallos.get(String(host).toLowerCase()); return f && Date.now() - f.ts < 60000 ? f.codigo : null; }

  _atiende(canal, cliente) {
    const c = { canal, quien: null, salida: null, corta: () => { cliente.destroy(); if (c.salida) c.salida.destroy(); } };
    this.conexiones.add(c);
    cliente.on('close', () => { this.conexiones.delete(c); if (c.salida) c.salida.destroy(); });
    cliente.on('error', () => cliente.destroy());
    let buf = Buffer.alloc(0), fase = 'saludo';
    const lee = (d) => {
      buf = Buffer.concat([buf, d]);
      if (fase === 'saludo') {
        if (buf.length < 2 || buf.length < 2 + buf[1]) return;
        if (buf[0] !== 5) return c.corta();
        buf = buf.subarray(2 + buf[1]); fase = 'peticion';
        cliente.write(Buffer.from([5, 0]));
      }
      if (fase !== 'peticion' || buf.length < 5) return;
      const tipo = buf[3], largo = tipo === 1 ? 4 : tipo === 4 ? 16 : tipo === 3 ? 1 + buf[4] : 0;
      if (buf[0] !== 5 || buf[1] !== 1 || !largo) { cliente.end(RESPUESTA(7)); return; }
      if (buf.length < 4 + largo + 2) return;
      const dir = buf.subarray(4, 4 + largo), puerto = buf.readUInt16BE(4 + largo);
      const host = tipo === 3 ? dir.subarray(1).toString('latin1') : tipo === 1 ? [...dir].join('.') : dir.toString('hex').match(/.{4}/g).map((x) => x.replace(/^0{1,3}/, '')).join(':');
      const resto = buf.subarray(4 + largo + 2);
      fase = 'listo'; cliente.off('data', lee); cliente.pause();
      this._une(canal, c, cliente, host, puerto, resto);
    };
    cliente.on('data', lee);
  }

  async _une(canal, c, cliente, host, puerto, resto) {
    if (esDeCasa(host)) { cliente.end(RESPUESTA(NO_PERMITIDO)); return; }
    const web = canal.duenos.get(host.toLowerCase() + ':' + puerto) || this.webDe(host), nadie = () => cliente.destroyed || this.canales.get(canal.id) !== canal;
    c.quien = web + '|' + canal.id;
    let puertoTor;
    try { puertoTor = await this._conPlazo(this.puertoTor()); } catch { puertoTor = 0; }
    if (nadie()) return c.corta();
    if (!puertoTor) { cliente.end(RESPUESTA(NO_LLEGA)); return; }

    /* Lo que dice la página antes de que conteste la salida: un saludo TLS (0x16) o nada
       (punto 2 de arriba). Se guarda por si hay que repetirlo con otro servidor. */
    const dicho = []; let bytes = 0, abierta = null, contesta = false, avisado = false;
    // Unidos del todo solo cuando la salida ha contestado Y lo primero de la página ya se ha mirado.
    const une = () => { if (contesta && dicho.length) { cliente.off('data', oye); cliente.pipe(abierta); } };
    const oye = (d) => {
      if (!dicho.length && d[0] !== 0x16 && !/\.onion$/i.test(host)) { this.sinCifrar++; return c.corta(); }
      dicho.push(d); bytes += d.length; if (bytes > 65536) cliente.pause();
      if (abierta) abierta.write(d);
      une();
    };
    const usuario = Buffer.from(c.quien.slice(-255), 'latin1');

    const sale = async (vez) => {
      let destino = host;
      try { if (this.nombre && !net.isIP(host)) destino = await this.nombre(canal.id, web, host); } catch { /* por donde diga Tor */ }
      if (nadie()) return c.corta();
      const elegida = destino !== host, clave = Buffer.from(this._clave(c.quien), 'latin1'), nombre = Buffer.from(destino, 'latin1');
      const t = c.salida = net.connect({ port: puertoTor, host: '127.0.0.1', noDelay: true, allowHalfOpen: true });
      let reloj = null;
      // Un servidor elegido que no contesta: se prueba con otro sin que la página se entere.
      const otra = () => {
        clearTimeout(reloj);
        if (!elegida || vez >= VECES || c.salida !== t || nadie()) return false;
        this.alFallar(canal.id, destino);
        c.salida = abierta = null; t.removeAllListeners(); t.on('error', () => {}); t.destroy();
        sale(vez + 1);
        return true;
      };
      if (elegida) reloj = setTimeout(() => { if (!otra()) c.corta(); }, this.esperaElegida);
      t.on('error', () => c.corta());
      t.on('close', () => { clearTimeout(reloj); cliente.destroy(); });
      /* Con Tor se va paso a paso (saludo, clave, petición): si le llega todo junto se
         salta respuestas. Es dentro del equipo y no cuesta nada; lo que ahorra el viaje
         es mandar la petición y lo primero que diga Chromium sin esperar a que conteste. */
      const acceso = Buffer.concat([Buffer.from([1, usuario.length]), usuario, Buffer.from([clave.length]), clave]);
      const pide = Buffer.concat([Buffer.from([5, 1, 0]), net.isIPv4(host) ? Buffer.concat([Buffer.from([1]), Buffer.from(host.split('.').map(Number))]) : Buffer.concat([Buffer.from([3, nombre.length]), nombre]), Buffer.from([puerto >> 8, puerto & 255])]);
      let buf = Buffer.alloc(0), paso = 'saludo';
      t.write(Buffer.from([5, 1, 2]));                                                            // solo con usuario y contraseña
      const lee = (d) => {
        buf = Buffer.concat([buf, d]);
        if (paso === 'saludo') {
          if (buf.length < 2) return;
          if (buf[0] !== 5 || buf[1] !== 2) return c.corta();
          buf = buf.subarray(2); paso = 'acceso'; t.write(acceso);
        }
        if (paso === 'acceso') {
          if (buf.length < 2) return;
          if (buf[1] !== 0) return c.corta();
          buf = buf.subarray(2); paso = 'peticion';
          t.write(pide); for (const x of dicho) t.write(x);
          abierta = t;
          if (!avisado) {
            avisado = true;
            cliente.write(RESPUESTA(BIEN));      // sin esperar a la salida: ver el punto 4 de arriba
            if (resto.length) oye(resto);
            cliente.on('data', oye); cliente.resume();
          }
        }
        if (buf.length < 5) return;
        if (buf[1] !== 0) {
          if (otra()) return;
          this.fallos.delete(host.toLowerCase()); this.fallos.set(host.toLowerCase(), { codigo: buf[1], ts: Date.now() });
          if (this.fallos.size > 200) this.fallos.delete(this.fallos.keys().next().value);
          return c.corta();
        }
        const fin = buf[3] === 4 ? 22 : buf[3] === 3 ? 7 + buf[4] : 10;
        if (buf.length < fin) return;
        clearTimeout(reloj);
        this.fallos.delete(host.toLowerCase());
        t.off('data', lee); contesta = true;
        const datos = buf.subarray(fin);
        if (datos.length) cliente.write(datos);
        t.pipe(cliente); une();
      };
      t.on('data', lee);
    };
    sale(1);
  }

  _conPlazo(p) { let r; return Promise.race([p, new Promise((_, mal) => { r = setTimeout(() => mal(new Error('plazo')), this.plazo); })]).finally(() => clearTimeout(r)); }
}

module.exports = { Puente, esDeCasa };
