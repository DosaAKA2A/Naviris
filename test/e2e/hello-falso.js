// Solo para las pruebas: hace de Windows Hello (siempre «verificado»), para no pedir
// la huella. Lo carga arranca() con `electron -r`; la aplicación no lo conoce.
'use strict';
const cp = require('node:child_process');
const { EventEmitter } = require('node:events');
const real = cp.spawn;
cp.spawn = function (orden, args, ...resto) {
  if (!/powershell/i.test(orden) || !Buffer.from(String(args[args.length - 1]), 'base64').toString('utf16le').includes('RESULT=')) return real.call(this, orden, args, ...resto);
  const p = new EventEmitter(); p.stdout = new EventEmitter();
  setImmediate(() => { p.stdout.emit('data', 'RESULT=Verified'); p.emit('close', 0); });
  return p;
};
