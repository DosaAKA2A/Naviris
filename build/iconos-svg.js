// Los iconos de la app (Dosa, 2026-12-20). Uno por tema: src/icono-app.js
// decide cuál toca. El símbolo es el de IRIOS y NO se redibuja: solo se escala.
// En los tamaños pequeños ocupa más placa, para que no se pierda en la barra.
const PLACA = 'M270 0H754C920 0 1024 104 1024 270V754C1024 920 920 1024 754 1024H270C104 1024 0 920 0 754V270C0 104 104 0 270 0Z';
const FUERA = 'M138 0H226A138 138 0 0 1 364 138V226A138 138 0 0 1 226 364H138A138 138 0 0 1 0 226V138A138 138 0 0 1 138 0Z';
const HUECO = 'M47.83 204.8L159.2 316.17A111 111 0 0 0 316.17 159.2L204.8 47.83A111 111 0 0 0 47.83 204.8Z';
const SIMBOLO = FUERA + HUECO;

const paradas = (s) => s.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('');
const lineal = (id, s, v = 'x1="0" y1="0" x2="0" y2="1"') => `<linearGradient id="${id}" ${v}>${paradas(s)}</linearGradient>`;
const radial = (id, s, v) => `<radialGradient id="${id}" ${v}>${paradas(s)}</radialGradient>`;
const DIAGONAL = 'x1="0" y1="0" x2="1" y2="1"';
const simbolo = (relleno, extra = '') => `<path d="${SIMBOLO}" fill-rule="evenodd" fill="${relleno}" ${extra}/>`;
const canto = (grosor) => `<path d="${SIMBOLO}" fill="none" stroke="url(#e)" stroke-width="${grosor}" clip-path="url(#C)"/>`;

// Los tres temas de carbón comparten dibujo: el color vivo cae a su tono más oscuro y el logo se
// vuelve translúcido hacia abajo. `tonos`: de arriba abajo; `sombra`, la del logo; `filo`, su canto.
const carbon = (luz, tonos, sombra, filo) => ({
  luz: [luz, .8], fondo: 'url(#f)',
  defs: lineal('f', [[0, tonos[0]], [.45, tonos[1]], [1, tonos[2]]]) +
    lineal('w', [[0, '#fff'], [.42, '#fff', .97], [1, '#fff', .5]]) +
    lineal('e', [[0, '#fff'], [1, filo, .75]]),
  logo: `<g transform="translate(0 10)">${simbolo(sombra, 'opacity=".3" filter="url(#b12)"')}</g>` + simbolo('url(#w)') + canto(3.4)
});

const ICONOS = {
  // Logo claro encajado en un hueco negro, con un filo de luz
  grabado: {
    luz: ['#fff', .8], fondo: 'url(#f)',
    defs: radial('f', [[0, '#3a3b44'], [.6, '#1f2025'], [1, '#131316']], 'cx=".62" cy=".05" r="1.05"') +
      lineal('w', [[0, '#ffffff'], [.55, '#f1f0fa'], [1, '#cfcde6']], DIAGONAL) +
      lineal('h', [[0, '#fff', .08], [.5, '#fff', .12], [1, '#fff', .5]]),
    logo: `<path d="${FUERA}" fill="none" stroke="url(#h)" stroke-width="57"/><path d="${FUERA}" fill="#050507" stroke="#050507" stroke-width="53"/>` + simbolo('url(#w)')
  },
  rojo: carbon('#ffb3c2', ['#ff1f4e', '#e80534', '#7d0420'], '#5a0014', '#ffd5dd'),
  azul: carbon('#b3cdff', ['#3d82ff', '#1f6bff', '#082f86'], '#04184a', '#d3e2ff'),
  rosanegro: carbon('#ffc0dd', ['#ff4fa6', '#ec2a8b', '#7f0c46'], '#4d0429', '#ffd6e9'),
  // Acid: carbón con un fondo verdoso y el logo en el lima del tema, encendido
  acido: {
    luz: ['#e6ff9a', .7], fondo: 'url(#f)',
    defs: radial('f', [[0, '#33401f'], [.55, '#171d12'], [1, '#0a0c09']], 'cx=".75" cy="0" r="1.15"') +
      lineal('w', [[0, '#f1ff9c'], [.45, '#c6f044'], [1, '#6fbf2c']]) + lineal('e', [[0, '#fff', .95], [.5, '#f4ffc4', .4], [1, '#eaff9a', .9]]),
    logo: `<g opacity=".3">${simbolo('#b8e351', 'filter="url(#b12)"')}</g>` + simbolo('url(#w)') + canto(3)
  },
  // Claro: aluminio con el logo del rojo al naranja, como en la esquina de ese tema
  claro: {
    luz: ['#fff', 1], fondo: 'url(#f)',
    defs: radial('f', [[0, '#ffffff'], [.45, '#e9eaee'], [1, '#b7bac4']], 'cx=".3" cy=".05" r="1.15"') +
      lineal('w', [[0, '#d93a2b'], [.5, '#f0692a'], [1, '#ffa63a']], DIAGONAL) + lineal('e', [[0, '#ffd2b8', .9], [1, '#ffe2b4', .9]]),
    logo: `<g transform="translate(0 9)">${simbolo('#7a2a08', 'opacity=".28" filter="url(#b12)"')}</g>` + simbolo('url(#w)') + canto(3)
  },
  // Vidrio ahumado con la luz entrando por abajo
  cristal: {
    luz: ['#fff', 1], fondo: 'url(#f)',
    defs: lineal('f', [[0, '#3b1230'], [.5, '#8a1c46'], [.82, '#ff5b74'], [1, '#ffd9cf']], 'x1=".35" y1="0" x2=".65" y2="1"') +
      lineal('w', [[0, '#fff', .82], [1, '#fff', .96]]) + lineal('e', [[0, '#fff'], [1, '#fff', .8]]) +
      radial('q', [[0, '#fff', .75], [1, '#fff', .1]], 'cx=".2" cy=".8" r=".9"') + lineal('v', [[0, '#fff', .22], [1, '#fff', 0]]),
    detras: '<path d="M0 0H1024V300C760 250 420 420 0 380Z" fill="url(#v)"/>' +
      '<path d="M62 800C150 770 300 850 400 930 420 960 330 975 230 965 120 950 40 830 62 800Z" fill="url(#q)" filter="url(#b5)"/>',
    logo: `<g opacity=".3">${simbolo('#fff', 'filter="url(#b12)"')}</g>` + simbolo('url(#w)') +
      `<g clip-path="url(#C)"><path d="${SIMBOLO}" fill="none" stroke="#ff5b7c" stroke-opacity=".28" stroke-width="10" filter="url(#b5)"/></g>` + canto(3)
  }
};

const anchoLogo = (px) => (px <= 24 ? 740 : px <= 48 ? 680 : 610);

function svg(nombre, px) {
  const { defs, fondo, detras = '', logo, luz: [color, fuerza] } = ICONOS[nombre];
  const ancho = anchoLogo(px), margen = (1024 - ancho) / 2;
  const borrosos = [5, 12].map((n) => `<filter id="b${n}" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="${n}"/></filter>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 1024 1024"><defs>${borrosos}` +
    `<clipPath id="K"><path d="${PLACA}"/></clipPath><clipPath id="C"><path d="${SIMBOLO}" clip-rule="evenodd"/></clipPath>` +
    lineal('L', [[0, color, fuerza], [.28, color, fuerza * .5], [.5, color, fuerza * .14], [.74, color, fuerza * .3], [1, color, fuerza * .75]], DIAGONAL) +
    `${defs}</defs><g clip-path="url(#K)"><path d="${PLACA}" fill="${fondo}"/>${detras}` +
    `<g transform="translate(${margen} ${margen}) scale(${ancho / 364})">${logo}</g>` +
    `<path d="${PLACA}" fill="none" stroke="url(#L)" stroke-width="${Math.max(11, 1024 / px)}"/></g></svg>`;
}

// Android (Dosa, 2026-12-21): Grabado completo, con su placa, su hueco y su filo de luz, y el logo
// más grande. El lanzador pone la forma (círculo, cuadrado…), así que el fondo va entero y sin
// borde. De los 108 dp se ven 72: la placa de 1024.
const ANCHO_ANDROID = 700;
function capaAndroid(capa, px) {
  const { defs, logo } = ICONOS.grabado, margen = (1024 - ANCHO_ANDROID) / 2, entero = capa === 'entero';
  // El degradado de la placa, fijado a los 1024 visibles para que no se estire con el fondo
  const placa = defs.replace('id="f" cx=".62" cy=".05" r="1.05"', 'id="f" gradientUnits="userSpaceOnUse" cx="635" cy="51" r="1075"');
  const fondo = `<path d="${entero ? PLACA : 'M-256-256H1280V1280H-256Z'}" fill="url(#f)"/>`;
  const dibujo = `<g transform="translate(${margen} ${margen}) scale(${ANCHO_ANDROID / 364})">${logo}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="${entero ? '0 0 1024 1024' : '-256 -256 1536 1536'}">` +
    `<defs>${placa}</defs>${capa === 'logo' ? '' : fondo}${capa === 'fondo' ? '' : dibujo}</svg>`;
}

module.exports = { NOMBRES: Object.keys(ICONOS), BASE: 'grabado', TAMANOS: [256, 128, 64, 48, 40, 32, 24, 20, 16], SIMBOLO, ANCHO_ANDROID, svg, capaAndroid };
