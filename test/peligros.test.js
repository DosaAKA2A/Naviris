'use strict';
const test = require('node:test');
const assert = require('node:assert');
const p = require('../src/peligros');

test('peligros: lee los tres formatos de lista y se salta comentarios y reglas con ruta', () => {
  const s = p.leeLista([
    '! comentario', '# otro', '',
    'malo.example',
    '0.0.0.0 hosts.example', '127.0.0.1 local.example',
    '||regla.example^$important,all', '||conruta.example/algo', '||comodin*.example^',
    'Mayusculas.Example.',
    'localhost', 'no-es-dominio'
  ].join('\n'));
  assert.deepStrictEqual([...s].sort(), ['hosts.example', 'local.example', 'malo.example', 'mayusculas.example', 'regla.example']);
});

test('peligros: los dominios con acentos se guardan y se buscan en punycode', () => {
  const s = p.leeLista('||yoütu.be^$all');
  const ascii = p.normaliza('yoütu.be');
  assert.ok(ascii.startsWith('xn--'));
  assert.ok(s.has(ascii));
  assert.strictEqual(p.tipoDe('yoütu.be', { 'ip-logger': s }), 'ip-logger');
});

test('peligros: casa el dominio y sus subdominios, no los que solo se parecen', () => {
  const listas = { phishing: new Set(['malo.example']), malware: new Set(['x.github.io']) };
  assert.strictEqual(p.tipoDe('malo.example', listas), 'phishing');
  assert.strictEqual(p.tipoDe('a.b.malo.example', listas), 'phishing');
  assert.strictEqual(p.tipoDe('nomalo.example', listas), null);
  assert.strictEqual(p.tipoDe('malo.example.com', listas), null);
  // De un alojamiento compartido se marca el subdominio, no el alojamiento entero.
  assert.strictEqual(p.tipoDe('x.github.io', listas), 'malware');
  assert.strictEqual(p.tipoDe('y.github.io', listas), null);
  assert.strictEqual(p.tipoDe('github.io', listas), null);
});

test('peligros: los IP loggers de la casa funcionan sin listas bajadas', () => {
  assert.deepStrictEqual(p.revisa('https://grabify.link/ABC123'), { tipo: 'ip-logger', host: 'grabify.link' });
  assert.strictEqual(p.revisa('https://www.iplogger.org/x').tipo, 'ip-logger');
  assert.strictEqual(p.revisa('https://youtube.com/watch?v=1'), null);
  assert.strictEqual(p.revisa('naviris://inicio'), null);
  assert.strictEqual(p.revisa('no es una url'), null);
});

test('peligros: «Entrar igualmente» deja pasar ese dominio y sus subdominios, nada más', () => {
  assert.ok(p.revisa('https://2no.co/a'));
  assert.ok(p.permite('2no.co'));
  assert.strictEqual(p.revisa('https://2no.co/a'), null);
  assert.strictEqual(p.revisa('https://sub.2no.co/a'), null);
  assert.ok(p.revisa('https://yip.su/a'));
});

test('peligros: el aviso recuerda tipo, origen, fuente y dónde reportar', () => {
  p.apunta('https://grabify.link/Z', { tipo: 'ip-logger', host: 'grabify.link' }, 'https://bit.ly/abc');
  const i = p.infoDe('https://grabify.link/Z');
  assert.strictEqual(i.origen, 'https://bit.ly/abc');
  assert.strictEqual(i.fuente, 'Lista de IP loggers');
  assert.strictEqual(i.reporte, p.REPORTE['ip-logger']);
  assert.strictEqual(p.infoDe('https://otra.example/'), null);
});

test('peligros: reconoce los acortadores de redirección simple', () => {
  assert.ok(p.esAcortador('https://bit.ly/3xYz'));
  assert.ok(p.esAcortador('https://www.tinyurl.com/abc'));
  assert.ok(p.esAcortador('https://t.co/abc'));
  assert.ok(!p.esAcortador('https://ouo.io/abc'));     // pasarela con anuncios: Strainer
  assert.ok(!p.esAcortador('https://notbit.ly/abc'));
  assert.ok(!p.esAcortador('ftp://bit.ly/abc'));
});

test('peligros: todos los IP loggers de la casa son dominios válidos', () => {
  for (const h of p.IP_LOGGERS) assert.ok(p.normaliza(h), h);
});
