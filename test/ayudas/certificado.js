// Un certificado autofirmado para los servidores https de las pruebas, hecho al momento
// con node:crypto: así no hay ninguna clave privada guardada en el repo.
'use strict';
const crypto = require('node:crypto');

const der = (tipo, ...partes) => {
  const c = Buffer.concat(partes.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p))));
  const largo = c.length < 128 ? [c.length] : c.length < 256 ? [0x81, c.length] : [0x82, c.length >> 8, c.length & 255];
  return Buffer.concat([Buffer.from([tipo, ...largo]), c]);
};
const SHA256_RSA = der(0x30, der(0x06, [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b]), der(0x05));
const nombre = (cn) => der(0x30, der(0x31, der(0x30, der(0x06, [0x55, 0x04, 0x03]), der(0x0c, cn))));
const fecha = (ms) => der(0x17, new Date(ms).toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z');

function certificado(dominios) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const san = der(0x30, der(0x06, [0x55, 0x1d, 0x11]), der(0x04, der(0x30, ...dominios.map((d) => der(0x82, d)))));
  const cuerpo = der(0x30, der(0xa0, der(0x02, [2])), der(0x02, [1]), SHA256_RSA, nombre('Naviris pruebas'),
    der(0x30, fecha(Date.now() - 864e5), fecha(Date.now() + 864e5 * 30)), nombre(dominios[0]),
    publicKey.export({ type: 'spki', format: 'der' }), der(0xa3, der(0x30, san)));
  const firma = crypto.sign('sha256', cuerpo, privateKey);
  const cert = der(0x30, cuerpo, SHA256_RSA, der(0x03, [0], firma));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: '-----BEGIN CERTIFICATE-----\n' + cert.toString('base64').replace(/(.{64})/g, '$1\n') + '\n-----END CERTIFICATE-----\n' };
}
module.exports = { certificado };
