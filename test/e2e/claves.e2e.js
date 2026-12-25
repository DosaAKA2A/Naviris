/* CLAVES DE PASO con «Bloquear claves de acceso» puesto, como viene. Microsoft (Outlook) no la pide en la página
   donde eliges «cara, huella o PIN», sino en la siguiente, nada más cargar: ahí ya no hay un gesto y Naviris la
   rechazaba sin que saliera Windows Hello (Dosa, 2026-12-25). Con un autenticador virtual, para que Windows no saque
   su ventana encima de quien esté usando el equipo. */
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { arranca, hasta } = require('./naviris.js');

const pagina = (cuerpo) => () => ({ tipo: 'text/html; charset=utf-8', cuerpo: `<!doctype html><title>cargando</title><body style="margin:0">${cuerpo}` });
// La clave guardada. Va en la lista de la petición, como la manda Microsoft: sin lista, Electron no la busca en el autenticador virtual
const CLAVE = crypto.randomBytes(16);
// La página de Microsoft: pide la clave sola al cargar y, si se repite, otra vez
const PIDE = pagina(`<script>
  const pide = () => navigator.credentials.get({ publicKey: { challenge: new Uint8Array(32), rpId: location.hostname, allowCredentials: [{ type: 'public-key', id: Uint8Array.from(${JSON.stringify([...CLAVE])}) }], userVerification: 'preferred' } }).then(() => 'entra', (e) => e.message.includes('sin que el usuario') ? 'frenada' : 'otra cosa: ' + e.message);
  addEventListener('load', async () => { const una = await pide(); document.title = una + ' / ' + await pide(); });
</script>`);
const ELIGE = (destino) => pagina(`<form method="post" action="${destino}"><button style="position:fixed;inset:0;width:100%;height:100%">Usar cara, huella o PIN</button></form>`);

let n;
before(async () => { n = await arranca(); }, { timeout: 60000 });
after(async () => { await n?.cierra(); }, { timeout: 30000 });

async function abre(url, rutas, sitio) {
  const web = await n.abre(url, rutas);
  await web.envia('WebAuthn.enable', { enableUI: false });
  const { authenticatorId } = await web.envia('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  const clave = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
  await web.envia('WebAuthn.addCredential', { authenticatorId, credential: { credentialId: CLAVE.toString('base64'), isResidentCredential: true, rpId: sitio, privateKey: clave, userHandle: Buffer.from('uno').toString('base64'), signCount: 0 } });
  return web;
}
const resultado = (web) => hasta(async () => { const t = await web.evalua('document.title'); return / \/ /.test(t) && t; }, 20000);
const FIDO = 'https://login.microsoft.com/consumers/fido/get';

test('Outlook: al elegir cara, huella o PIN, la página siguiente puede pedir la clave de paso, una vez', { timeout: 60000 }, async () => {
  const web = await abre('https://login.live.com/elige', [['https://login.live.com/*', ELIGE(FIDO)], ['https://login.microsoft.com/*', PIDE]], 'login.microsoft.com');
  await web.clic(200, 200);
  assert.equal(await resultado(web), 'entra / frenada');
});

test('sin que nadie toque nada, una web no puede pedirla', { timeout: 60000 }, async () => {
  const web = await abre('https://login.live.com/nada', [['https://login.live.com/*', pagina('')], ['https://login.microsoft.com/*', PIDE]], 'login.microsoft.com');
  await web.envia('Page.navigate', { url: FIDO });
  assert.equal(await resultado(web), 'frenada / frenada');
});

test('X sigue sin poder pedirla por su cuenta, aunque llegues con un clic', { timeout: 60000 }, async () => {
  const web = await abre('https://ejemplo.com/enlace', [['https://ejemplo.com/*', ELIGE('https://x.com/home')], ['https://x.com/*', PIDE]], 'x.com');
  await web.clic(200, 200);
  assert.equal(await resultado(web), 'frenada / frenada');
});
