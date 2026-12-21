/* Gestor de contraseñas y de tarjetas. */

/* ============ Gestor de contraseñas ============ */
/* Copiar una contraseña o una tarjeta (auditoría 2026-10). Va por main, que no
   depende del foco: el writeText('') del renderer fallaba en silencio justo en
   el caso normal (pegar en otra aplicación) y el secreto se quedaba en el
   portapapeles. Y a los 20 s solo se borra si sigue ahí: lo que copiaras
   después no se toca. marcaSensible: el widget Portapapeles no lo apunta. */
function copiaSecreto(valor, aviso) {
  marcaSensible(valor);
  window.navirisApp.clipWrite(valor).then((ok) => {
    if (!ok) { toast('No se pudo copiar'); return; }
    toast(aviso);
    setTimeout(async () => { if ((await window.navirisApp.clipRead().catch(() => '')) === valor) window.navirisApp.clipWrite(''); }, 20000);
  });
}
async function renderPasswords() {
  const list = await window.navirisApp.pwList();
  els.pwList.innerHTML = '';
  for (const e of list) {
    const item = document.createElement('div'); item.className = 'pw-item';
    const ic = document.createElement('span'); ic.className = 'pw-ic'; ic.innerHTML = window.icon('key');
    ponFavicon(ic, 'https://' + e.site);
    const info = document.createElement('div'); info.className = 'pw-info';
    const sub = document.createElement('div'); sub.className = 'pw-sub'; sub.textContent = e.username || '••••••••';
    info.innerHTML = `<div class="pw-site">${escapeHtml(e.site)}</div>`; info.appendChild(sub);
    const acts = document.createElement('div'); acts.className = 'pw-acts';
    const eye = document.createElement('button'); eye.title = 'Ver contraseña (Windows Hello)'; eye.innerHTML = window.icon('eye');
    eye.addEventListener('click', async () => {
      eye.disabled = true; const r = await window.navirisApp.pwReveal(e.id); eye.disabled = false;
      if (r.ok) { sub.textContent = r.password; setTimeout(() => { sub.textContent = e.username || '••••••••'; }, 15000); }
      else toast(r.error === 'verificacion cancelada' ? 'Verificación cancelada' : 'No se pudo verificar');
    });
    const copy = document.createElement('button'); copy.title = 'Copiar contraseña (Windows Hello)'; copy.innerHTML = window.icon('clipboard');
    copy.addEventListener('click', async () => {
      copy.disabled = true; const r = await window.navirisApp.pwReveal(e.id); copy.disabled = false;
      if (r.ok) copiaSecreto(r.password, 'Contraseña copiada (se borra en 20 s)');
      else toast('Verificación cancelada');
    });
    const del = document.createElement('button'); del.className = 'del'; del.title = 'Eliminar'; del.innerHTML = window.icon('trash');
    // La papelera está pegada a "Copiar": se confirma, que no hay deshacer.
    del.addEventListener('click', () => promptConfirm('¿Borrar la contraseña de ' + (e.username ? e.username + ' en ' : '') + e.site + '?', 'No se puede deshacer.', async () => { await window.navirisApp.pwDelete(e.id); renderPasswords(); }));
    acts.append(eye, copy, del); item.append(ic, info, acts); els.pwList.appendChild(item);
  }
}
function togglePwPanel(force) {
  const open = force !== undefined ? force : els.pwPanel.classList.contains('hidden');
  // Se repinta la pestaña que está a la vista (antes, siempre Contraseñas aunque se viera Tarjetas)
  if (open) { closeRightPanels(); els.pwPanel.classList.remove('hidden'); els.sbPasswords.classList.add('open'); switchPwTab(pestanaPw()); }
  else { els.pwPanel.classList.add('hidden'); els.sbPasswords.classList.remove('open'); els.pwForm.classList.add('hidden'); cierraFormTarjeta(); cierraFormDir(); }
}
els.sbPasswords.addEventListener('click', async () => {
  const info = await window.navirisApp.pwAvailable();
  if (!info.encryption) { toast('El cifrado seguro no está disponible en este sistema'); return; }
  togglePwPanel();
});
$('#pw-close').addEventListener('click', () => togglePwPanel(false));
els.pwAddbtn.addEventListener('click', () => {
  // Abre el formulario de la pestaña activa del panel (contraseñas, tarjetas o direcciones)
  const cual = pestanaPw();
  if (cual === 'cards') { if (cardEls.form.classList.contains('hidden')) abreFormTarjeta(null); else cierraFormTarjeta(); return; }
  if (cual === 'dirs') { if (dirEls.form.classList.contains('hidden')) abreFormDir(null); else cierraFormDir(); return; }
  els.pwForm.classList.toggle('hidden'); els.pwSite.value = ''; els.pwUser.value = ''; els.pwPass.value = ''; els.pwSite.focus();
});
els.pwImport.addEventListener('click', async () => {
  toast('Elige el CSV exportado desde tu navegador (Configuración → Contraseñas → Exportar)');
  const r = await window.navirisApp.pwImportCsv();
  if (r.ok) { renderPasswords(); toast(`Importadas: ${r.added} nuevas, ${r.updated} actualizadas`); }
  else if (!r.canceled) toast('No se pudo importar: ' + (r.error || 'archivo no válido'));
});
els.pwCancel.addEventListener('click', () => els.pwForm.classList.add('hidden'));
els.pwForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const site = hostOf(els.pwSite.value.includes('://') ? els.pwSite.value : 'https://' + els.pwSite.value) || els.pwSite.value.trim();
  if (!site || !els.pwPass.value) { toast('Falta el sitio o la contraseña'); return; }
  // Con http:// o https:// escrito vale ese; sin él, main supone https salvo en la red de casa (credenciales.js).
  const esquema = (/^(https?):\/\//i.exec(els.pwSite.value.trim()) || [])[1]?.toLowerCase();
  const r = await window.navirisApp.pwAdd(site, els.pwUser.value.trim(), els.pwPass.value, esquema);
  if (r.ok) { els.pwForm.classList.add('hidden'); renderPasswords(); toast('Contraseña guardada y cifrada'); }
  else toast('No se pudo guardar');
});

/* ============ Tarjetas y direcciones (pestañas del panel de contraseñas) ============
   Diseño Bento elegido por Dosa (2026-12-21): lista con miniaturas en el color
   de cada tarjeta y formulario con la tarjeta en vista previa, que reconoce la
   marca al escribir el número. Direcciones en bloques; la principal, invertida. */
const cardEls = {
  tabPw: $('#pw-tab-pw'), tabCards: $('#pw-tab-cards'), tabDirs: $('#pw-tab-dirs'),
  secPw: $('#pw-sec-pw'), secCards: $('#pw-sec-cards'), secDirs: $('#pw-sec-dirs'),
  form: $('#card-form'), tit: $('#card-form-tit'), number: $('#card-number'), holder: $('#card-holder'), exp: $('#card-exp'),
  apodo: $('#card-apodo'), preview: $('#card-preview'), prevNum: $('#card-prev-num'), prevMarca: $('#card-prev-marca'),
  colores: $('#card-colores'), dir: $('#card-dir'), factTit: $('#card-fact-tit'), factSub: $('#card-fact-sub'),
  cancel: $('#card-cancel'), list: $('#card-list')
};
// La pestaña a la vista: 'pw', 'cards' o 'dirs' (true/false de antes = tarjetas/contraseñas).
function pestanaPw() { return !cardEls.secCards.classList.contains('hidden') ? 'cards' : !cardEls.secDirs.classList.contains('hidden') ? 'dirs' : 'pw'; }
function switchPwTab(cual) {
  if (cual === true) cual = 'cards'; else if (cual === false || !cual) cual = 'pw';
  cardEls.tabPw.classList.toggle('active', cual === 'pw'); cardEls.tabCards.classList.toggle('active', cual === 'cards'); cardEls.tabDirs.classList.toggle('active', cual === 'dirs');
  cardEls.secPw.classList.toggle('hidden', cual !== 'pw'); cardEls.secCards.classList.toggle('hidden', cual !== 'cards'); cardEls.secDirs.classList.toggle('hidden', cual !== 'dirs');
  document.querySelector('#pw-panel .mp-head > span').textContent = { pw: 'Contraseñas', cards: 'Tarjetas', dirs: 'Direcciones' }[cual];
  els.pwImport.classList.toggle('hidden', cual !== 'pw'); // el CSV es solo de contraseñas
  cierraFormTarjeta(); cierraFormDir();
  if (cual === 'cards') renderCards(); else if (cual === 'dirs') renderDirs(); else renderPasswords();
}
cardEls.tabPw.addEventListener('click', () => switchPwTab('pw'));
cardEls.tabCards.addEventListener('click', () => switchPwTab('cards'));
cardEls.tabDirs.addEventListener('click', () => switchPwTab('dirs'));

/* --- Marca y color --- */
function marcaDe(num) {
  num = String(num || '').replace(/\D/g, '');
  if (/^(5018|5020|5038|5893|6304|6759|676[1-3])/.test(num)) return 'Maestro';
  if (/^4/.test(num)) return 'Visa';
  if (/^62/.test(num)) return 'UnionPay';
  if (/^(5[1-5]|22[2-9]|2[3-6]|27[01]|2720)/.test(num)) return 'Mastercard';
  if (/^3[47]/.test(num)) return 'American Express';
  if (/^(6011|65|64[4-9])/.test(num)) return 'Discover';
  if (/^(30[0-5]|36|38)/.test(num)) return 'Diners';
  if (/^35/.test(num)) return 'JCB';
  return 'Tarjeta';
}
const COLORES_TJ = { grafito: ['#2c2c2f', '#111113'], azul: ['#2848c9', '#122266'], lila: ['#6a3fd8', '#2f1a6e'], turquesa: ['#127a8e', '#0a3a46'], verde: ['#1f8a4c', '#0d3f22'], oro: ['#c9961a', '#5e4407'], naranja: ['#e0601f', '#6b2a08'], rojo: ['#f50739', '#6b0016'], rosa: ['#d63c8c', '#5e1238'] };
const COLOR_DE_MARCA = { Visa: 'azul', Mastercard: 'grafito', 'American Express': 'turquesa', Discover: 'naranja', Maestro: 'lila', UnionPay: 'rojo', Diners: 'grafito', JCB: 'verde', Tarjeta: 'grafito' };
function pintaColor(el, color, marca) {
  const [a, b] = COLORES_TJ[color] || COLORES_TJ[COLOR_DE_MARCA[marca]] || COLORES_TJ.grafito;
  el.style.setProperty('--tj-a', a); el.style.setProperty('--tj-b', b);
}
// Las marcas se dibujan con letra y círculos, como en los formularios de pago.
function marcaHtml(marca) {
  const circ = (x, y) => `<span class="m-circ"><i style="background:${x}"></i><i style="background:${y}"></i></span>`;
  return ({
    Visa: '<span class="m-visa">VISA</span>', Mastercard: circ('#eb001b', '#f79e1b'), Maestro: circ('#eb001b', '#00a2e5'),
    'American Express': '<span class="m-amex">AMEX</span>', Discover: '<span class="m-txt">DISCOVER</span>',
    UnionPay: '<span class="m-txt">UnionPay</span>', JCB: '<span class="m-txt">JCB</span>', Diners: '<span class="m-txt">DINERS</span>'
  })[marca] || '';
}
const mmaa = (c) => `${String(c.expMonth).padStart(2, '0')}/${String(c.expYear).slice(-2)}`;

/* --- Lista --- */
async function renderCards() {
  const list = await window.navirisApp.cardsList();
  cardEls.list.innerHTML = '';
  for (const c of list) {
    const item = document.createElement('div'); item.className = 'tj-fila-tj'; item.title = 'Editar';
    const mini = document.createElement('span'); mini.className = 'tj-mini'; pintaColor(mini, c.color, c.brand);
    mini.style.background = 'linear-gradient(160deg, var(--tj-a), var(--tj-b))';
    const m = document.createElement('span'); m.className = 'tj-marca'; m.innerHTML = marcaHtml(c.brand); mini.append(m);
    const info = document.createElement('div'); info.className = 'pw-info';
    const tit = document.createElement('div'); tit.className = 'pw-site'; tit.textContent = c.apodo || c.brand;
    const sub = document.createElement('div'); sub.className = 'pw-sub card-num'; sub.textContent = `•••• ${c.last4} · ${mmaa(c)}`;
    info.append(tit, sub);
    const acts = document.createElement('div'); acts.className = 'pw-acts';
    const eye = document.createElement('button'); eye.title = 'Ver número completo (Windows Hello)'; eye.innerHTML = window.icon('eye');
    eye.addEventListener('click', async (e) => {
      e.stopPropagation();
      eye.disabled = true; const r = await window.navirisApp.cardsReveal(c.id); eye.disabled = false;
      if (r.ok) { sub.textContent = r.number.replace(/(\d{4})(?=\d)/g, '$1 '); setTimeout(() => { sub.textContent = `•••• ${c.last4} · ${mmaa(c)}`; }, 15000); }
      else toast(r.error === 'verificacion cancelada' ? 'Verificación cancelada' : 'No se pudo verificar');
    });
    const copy = document.createElement('button'); copy.title = 'Copiar número (Windows Hello)'; copy.innerHTML = window.icon('clipboard');
    copy.addEventListener('click', async (e) => {
      e.stopPropagation();
      copy.disabled = true; const r = await window.navirisApp.cardsReveal(c.id); copy.disabled = false;
      if (r.ok) copiaSecreto(r.number, 'Número copiado (se borra en 20 s)');
      else toast('Verificación cancelada');
    });
    const del = document.createElement('button'); del.className = 'del'; del.title = 'Eliminar'; del.innerHTML = window.icon('trash');
    del.addEventListener('click', (e) => { e.stopPropagation(); promptConfirm('¿Borrar la tarjeta ' + (c.apodo || c.brand) + ' •••• ' + c.last4 + '?', 'No se puede deshacer.', async () => { await window.navirisApp.cardsDelete(c.id); renderCards(); }); });
    acts.append(eye, copy, del); item.append(mini, info, acts);
    item.addEventListener('click', () => abreFormTarjeta(c));
    cardEls.list.appendChild(item);
  }
  const nueva = document.createElement('button'); nueva.type = 'button'; nueva.className = 'tj-nueva';
  nueva.innerHTML = window.icon('plus') + '<span>Añadir tarjeta</span>';
  nueva.addEventListener('click', () => abreFormTarjeta(null));
  cardEls.list.appendChild(nueva);
}

/* --- Formulario --- */
let tjEditando = null, tjColor = '';
function pintaVista() {
  const num = cardEls.number.value.replace(/\D/g, '');
  const marca = num ? marcaDe(num) : (tjEditando ? tjEditando.brand : 'Tarjeta');
  const ult = num.length >= 4 ? num.slice(-4) : (tjEditando && !num ? tjEditando.last4 : '');
  cardEls.prevNum.textContent = ult ? '•••• ' + ult : '•••• ••••';
  cardEls.prevMarca.innerHTML = marcaHtml(marca);
  pintaColor(cardEls.preview, tjColor, marca);
  for (const b of cardEls.colores.children) b.classList.toggle('on', b.dataset.color === tjColor);
}
cardEls.colores.append(...['', ...Object.keys(COLORES_TJ)].map((k) => {
  const b = document.createElement('button'); b.type = 'button'; b.dataset.color = k;
  b.title = k ? k[0].toUpperCase() + k.slice(1) : 'El de su marca';
  if (k) { b.style.setProperty('--tj-a', COLORES_TJ[k][0]); b.style.setProperty('--tj-b', COLORES_TJ[k][1]); } else b.className = 'marca';
  b.addEventListener('click', () => { tjColor = k; pintaVista(); });
  return b;
}));
async function pintaSelectorDir(dirId) {
  const dirs = await window.navirisApp.dirsList();
  cardEls.dir.innerHTML = '';
  const op = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; cardEls.dir.append(o); };
  op('', 'Sin dirección de facturación');
  for (const d of dirs) op(d.id, `${d.etiqueta} · ${[d.direccion, d.ciudad].filter(Boolean).join(', ')}`);
  op('__nueva', 'Añadir una dirección…');
  cardEls.dir.value = dirs.some((d) => d.id === dirId) ? dirId : '';
  const pintaFact = () => {
    const d = dirs.find((x) => x.id === cardEls.dir.value);
    cardEls.factTit.textContent = d ? d.etiqueta : 'Sin dirección de facturación';
    cardEls.factSub.textContent = d ? [d.direccion, d.piso, d.cp, d.ciudad].filter(Boolean).join(', ') : (dirs.length ? 'Elige una para rellenarla al pagar' : 'Añade una para rellenarla al pagar');
  };
  cardEls.dir.onchange = () => { if (cardEls.dir.value === '__nueva') { switchPwTab('dirs'); abreFormDir(null); return; } pintaFact(); };
  pintaFact();
}
function abreFormTarjeta(c) {
  tjEditando = c; tjColor = c ? c.color || '' : '';
  cardEls.tit.textContent = c ? 'Editar tarjeta' : 'Nueva tarjeta';
  cardEls.number.value = ''; cardEls.number.placeholder = c ? `•••• ${c.last4} (déjalo vacío para no cambiarlo)` : '0000 0000 0000 0000';
  cardEls.holder.value = c ? c.holder || '' : ''; cardEls.apodo.value = c ? c.apodo || '' : '';
  cardEls.exp.value = c ? mmaa(c) : '';
  pintaSelectorDir(c ? c.dirId : '');
  cardEls.list.classList.add('hidden'); cardEls.form.classList.remove('hidden');
  pintaVista();
  (c ? cardEls.holder : cardEls.number).focus();
}
function cierraFormTarjeta() { cardEls.form.classList.add('hidden'); cardEls.list.classList.remove('hidden'); tjEditando = null; }
cardEls.cancel.addEventListener('click', cierraFormTarjeta);
cardEls.form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const [mm, aa] = cardEls.exp.value.split('/');
  const r = await window.navirisApp.cardsAdd({
    id: tjEditando ? tjEditando.id : undefined, number: cardEls.number.value, holder: cardEls.holder.value.trim(),
    expMonth: mm, expYear: aa, apodo: cardEls.apodo.value.trim(), color: tjColor, dirId: cardEls.dir.value === '__nueva' ? '' : cardEls.dir.value
  });
  if (r.ok) { cierraFormTarjeta(); renderCards(); toast(r.updated ? 'Tarjeta actualizada' : 'Tarjeta guardada y cifrada'); }
  else toast(r.error || 'No se pudo guardar');
});
cardEls.number.addEventListener('input', () => {
  const digits = cardEls.number.value.replace(/\D/g, '').slice(0, 19);
  // American Express va en 4-6-5; el resto, de cuatro en cuatro.
  cardEls.number.value = /^3[47]/.test(digits) ? digits.replace(/^(\d{4})(\d{1,6})?(\d{1,5})?.*/, (_m, a, b, c) => [a, b, c].filter(Boolean).join(' ')) : digits.replace(/(\d{4})(?=\d)/g, '$1 ');
  pintaVista();
});
cardEls.exp.addEventListener('input', (e) => {
  let d = cardEls.exp.value.replace(/\D/g, '').slice(0, 4);
  if (d.length === 1 && +d > 1) d = '0' + d;
  cardEls.exp.value = d.length > 2 || (d.length === 2 && e.inputType !== 'deleteContentBackward') ? d.slice(0, 2) + '/' + d.slice(2) : d;
});

/* --- Direcciones --- */
const dirEls = {
  lista: $('#dir-lista'), form: $('#dir-form'), tit: $('#dir-form-tit'), cancel: $('#dir-cancel'), borrar: $('#dir-borrar'), principal: $('#dir-principal'),
  campos: ['etiqueta', 'nombre', 'apellidos', 'direccion', 'piso', 'cp', 'ciudad', 'provincia', 'pais', 'tel', 'email']
};
let dirEditando = null;
const ICONO_DIR = (d) => (/trabaj|oficina|work/i.test(d.etiqueta) ? 'building-office' : /casa|home|hogar/i.test(d.etiqueta) ? 'home' : 'map-pin');
async function renderDirs() {
  const dirs = (await window.navirisApp.dirsList()).sort((a, b) => (b.principal ? 1 : 0) - (a.principal ? 1 : 0));
  dirEls.lista.innerHTML = '';
  const rej = document.createElement('div'); rej.className = 'dir-rejilla';
  for (const d of dirs) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'dir-bx' + (d.principal ? ' principal' : '');
    b.innerHTML = `<span class="dir-ic">${window.icon(window.iconExists?.(ICONO_DIR(d)) ? ICONO_DIR(d) : 'map-pin')}</span><b></b><small></small>`;
    b.querySelector('b').textContent = d.etiqueta;
    b.querySelector('small').textContent = [d.direccion + (d.piso ? ', ' + d.piso : ''), [d.cp, d.ciudad].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
    b.title = 'Editar';
    b.addEventListener('click', () => abreFormDir(d));
    rej.append(b);
  }
  const nueva = document.createElement('button'); nueva.type = 'button'; nueva.className = 'dir-bx nueva';
  nueva.innerHTML = window.icon('plus') + '<span>Nueva dirección</span>';
  nueva.addEventListener('click', () => abreFormDir(null));
  rej.append(nueva);
  const nota = document.createElement('div'); nota.className = 'dir-nota';
  nota.textContent = dirs.length ? 'La principal es la primera que se ofrece al rellenar un envío. Se guardan cifradas en este equipo.' : 'Guarda tu dirección y un clic rellenará nombre, calle, ciudad, código postal, teléfono y email en los formularios de envío.';
  dirEls.lista.append(rej, nota);
}
function abreFormDir(d) {
  dirEditando = d;
  dirEls.tit.textContent = d ? 'Editar dirección' : 'Nueva dirección';
  for (const k of dirEls.campos) $('#dir-' + k).value = d ? d[k] || '' : '';
  dirEls.borrar.classList.toggle('hidden', !d);
  dirEls.principal.classList.toggle('hidden', !d || d.principal);
  dirEls.lista.classList.add('hidden'); dirEls.form.classList.remove('hidden');
  $('#dir-' + (d ? 'etiqueta' : 'nombre')).focus();
}
function cierraFormDir() { dirEls.form.classList.add('hidden'); dirEls.lista.classList.remove('hidden'); dirEditando = null; }
dirEls.cancel.addEventListener('click', cierraFormDir);
dirEls.form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const d = { id: dirEditando ? dirEditando.id : undefined };
  for (const k of dirEls.campos) d[k] = $('#dir-' + k).value;
  const r = await window.navirisApp.dirsSave(d);
  if (r.ok) { cierraFormDir(); renderDirs(); toast(dirEditando ? 'Dirección actualizada' : 'Dirección guardada'); }
  else toast(r.error || 'No se pudo guardar');
});
dirEls.borrar.addEventListener('click', () => {
  const d = dirEditando; if (!d) return;
  promptConfirm('¿Borrar la dirección «' + d.etiqueta + '»?', 'Las tarjetas que la usaban para facturar se quedan sin dirección.', async () => { await window.navirisApp.dirsDelete(d.id); cierraFormDir(); renderDirs(); });
});
dirEls.principal.addEventListener('click', async () => {
  const d = dirEditando; if (!d) return;
  await window.navirisApp.dirsPrincipal(d.id); cierraFormDir(); renderDirs(); toast('«' + d.etiqueta + '» es ahora la principal');
});
