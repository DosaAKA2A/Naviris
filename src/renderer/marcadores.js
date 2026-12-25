/* Marcadores con carpetas: barra, página de gestión, importación y dónde se guardan. */

/* ============ Marcadores con carpetas ============ */
let bookmarks = store.get('naviris.bookmarks2', migrateOld());
function migrateOld() { const old = store.get('naviris.bookmarks', null); return Array.isArray(old) ? old.map((b) => ({ type: 'link', title: b.title, url: b.url })) : []; }
/* ===== Dónde se guardan historial y marcadores =====
   Con un espacio protegido activo, los dos van a SU archivo cifrado; si no, al
   almacén de siempre. Todo lo demás de la interfaz sigue leyendo las mismas
   variables `history` y `bookmarks`, así que el panel del historial, la barra
   de marcadores y el importador funcionan igual sin enterarse. */
function espacioProtegidoActivo() {
  const e = espacioActivo ? espacioPorId(espacioActivo) : null;
  return (e && e.bloqueado) ? e : null;
}
function guardaHistorial() {
  const e = espacioProtegidoActivo();
  if (e) { guardaDatosEspacio(e.id); return; }
  store.set('naviris.history', history);
}
function guardaMarcadores() {
  const e = espacioProtegidoActivo();
  if (e) { guardaDatosEspacio(e.id); return; }
  store.set('naviris.bookmarks2', bookmarks);
}
let guardaEspTimer = null;
function guardaDatosEspacio(id) {
  // Se agrupan los guardados: navegar dispara muchos seguidos y cada uno cifra.
  // Los datos se toman AHORA: si en esos 400 ms se cambia de espacio, `history`
  // y `bookmarks` ya son los del General y acababan dentro de este archivo.
  const datos = { historial: history, marcadores: bookmarks };
  clearTimeout(guardaEspTimer);
  guardaEspTimer = setTimeout(() => {
    window.navirisApp.espGuarda(id, datos).catch(() => {});
  }, 400);
}
const saveBm = () => guardaMarcadores();
function bookmarksFlat() { const o = []; for (const it of bookmarks) { if (it.type === 'link') o.push(it); else if (it.type === 'folder') o.push(...it.children); } return o; }
function findBookmark(url) { return bookmarksFlat().find((b) => b.url === url); }
function removeBookmark(url) { bookmarks = bookmarks.filter((it) => !(it.type === 'link' && it.url === url)); bookmarks.forEach((it) => { if (it.type === 'folder') it.children = it.children.filter((c) => c.url !== url); }); saveBm(); }
const carpetasBm = () => bookmarks.filter((x) => x.type === 'folder');
const carpetaDe = (b) => carpetasBm().find((f) => f.children.includes(b)) || null;
// Guarda y repinta todo lo que enseña marcadores: barra, carpeta abierta, página y botón.
function refrescaBm() {
  saveBm();
  const abierta = folderPop && bookmarks.includes(folderPop.carpeta) ? folderPop.carpeta : null;
  renderBookmarksBar(); renderBookmarkTree(); syncNavUI();
  const btn = abierta && [...els.bookmarksBar.children].find((n) => n.bm === abierta);
  if (btn) openFolderPop(abierta, btn); else closeFolderPop();
}
/* Pone un marcador o una carpeta en otro sitio: dentro de `carpeta` (null = la
   barra), delante de `delante` (null = al final). Una carpeta no entra en otra. */
function ponBm(it, carpeta, delante = null) {
  if (it === delante || (it.type === 'folder' && carpeta)) return;
  const de = carpetaDe(it);
  if (de) de.children.splice(de.children.indexOf(it), 1);
  else if (bookmarks.includes(it)) bookmarks.splice(bookmarks.indexOf(it), 1);
  const lista = carpeta ? carpeta.children : bookmarks, i = delante ? lista.indexOf(delante) : -1;
  lista.splice(i < 0 ? lista.length : i, 0, it);
}
function quitaBm(it) { const l = carpetaDe(it)?.children || bookmarks, i = l.indexOf(it); if (i !== -1) l.splice(i, 1); }
function nuevaCarpeta(alCrear) {
  promptModal('Nueva carpeta', 'Nombre de la carpeta', (v) => { if (!v.trim()) return; const f = { type: 'folder', name: v.trim(), children: [] }; bookmarks.push(f); alCrear?.(f); refrescaBm(); });
}
function renombraBm(it) {
  const campo = it.type === 'folder' ? 'name' : 'title';
  promptModal(it.type === 'folder' ? 'Renombrar carpeta' : 'Renombrar marcador', it[campo], (v) => { if (v.trim()) { it[campo] = v.trim(); refrescaBm(); } }, { ok: 'Guardar', valor: it[campo] });
}
// Con marcadores dentro se confirma: una carpeta importada puede tener cientos y no hay deshacer.
function borraCarpeta(f) {
  const n = f.children.length, borra = () => { quitaBm(f); refrescaBm(); };
  if (!n) { borra(); return; }
  promptConfirm('¿Borrar la carpeta ' + f.name + '?', (n === 1 ? 'Se borra también el marcador que tiene dentro.' : 'Se borran también los ' + n + ' marcadores que tiene dentro.') + ' No se puede deshacer.', borra);
}
function menuMoverA(b, x, y) {
  const en = carpetaDe(b);
  showCtxMenu(x, y, [
    { label: 'Barra de marcadores', icon: 'bookmark', disabled: !en, action: () => { ponBm(b, null); refrescaBm(); } },
    ...carpetasBm().map((f) => ({ label: f.name, icon: 'folder', disabled: f === en, action: () => { ponBm(b, f); refrescaBm(); } })),
    { sep: true }, { label: 'Nueva carpeta…', icon: 'folder-plus', action: () => nuevaCarpeta((f) => ponBm(b, f)) }
  ], { titulo: 'Mover a' });
}
function menuDeMarcador(e, b) {
  e.preventDefault(); e.stopPropagation();
  const { clientX: x, clientY: y } = e;
  showCtxMenu(x, y, [
    ...linkMenu(b.url, () => { quitaBm(b); refrescaBm(); toast('Marcador eliminado'); }),
    { sep: true },
    { label: 'Renombrar…', icon: 'pencil-square', action: () => renombraBm(b) },
    { label: 'Mover a…', icon: 'folder', abrePanel: true, action: () => menuMoverA(b, x, y) },
    { label: 'Nueva carpeta…', icon: 'folder-plus', action: () => nuevaCarpeta() }
  ]);
}
function menuDeCarpeta(e, f) {
  e.preventDefault(); e.stopPropagation();
  showCtxMenu(e.clientX, e.clientY, [
    { label: 'Abrir todos (' + f.children.length + ')', icon: 'arrow-up-right', disabled: !f.children.length, action: () => {
      const abre = () => f.children.forEach((b) => openBackground(b.url));
      // Las pestañas de fondo entran dormidas, pero más de 15 llenan la barra sin querer.
      if (f.children.length > 15) promptConfirm('¿Abrir ' + f.children.length + ' pestañas?', 'Todas las de la carpeta ' + f.name + '.', abre, 'Abrir'); else abre();
    } },
    { sep: true },
    { label: 'Renombrar…', icon: 'pencil-square', action: () => renombraBm(f) },
    { label: 'Nueva carpeta…', icon: 'folder-plus', action: () => nuevaCarpeta() },
    { sep: true },
    { label: 'Eliminar carpeta', icon: 'trash', danger: true, action: () => borraCarpeta(f) }
  ]);
}
/* ===== Arrastrar marcadores =====
   En la barra, en una carpeta abierta y en la página de marcadores: soltar en el
   borde de otro lo pone delante o detrás; soltar en medio de una carpeta lo mete
   dentro. Parado encima de una carpeta de la barra, se abre para elegir sitio. */
let bmEnMano = null, abreCarpetaTimer = null;
function limpiaDestinoBm() {
  clearTimeout(abreCarpetaTimer); abreCarpetaTimer = null;
  document.querySelectorAll('.bm-antes, .bm-despues, .bm-dentro').forEach((n) => n.classList.remove('bm-antes', 'bm-despues', 'bm-dentro'));
}
function arrastrableBm(n, it, vertical) {
  n.bm = it; n.draggable = true;
  n.querySelectorAll('img').forEach((i) => { i.draggable = false; });
  n.addEventListener('dragstart', (e) => {
    e.stopPropagation(); bmEnMano = it; e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', it.url || it.name); n.classList.add('bm-en-mano');
  });
  n.addEventListener('dragend', () => { bmEnMano = null; limpiaDestinoBm(); n.classList.remove('bm-en-mano'); });
  const donde = (e) => {
    const r = n.getBoundingClientRect(), p = vertical ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    if (it.type === 'folder' && bmEnMano.type === 'link' && p > .25 && p < .75) return 'bm-dentro';
    return p < .5 ? 'bm-antes' : 'bm-despues';
  };
  // Una carpeta no entra en otra.
  const vale = () => bmEnMano && bmEnMano !== it && !(bmEnMano.type === 'folder' && carpetaDe(it));
  n.addEventListener('dragover', (e) => {
    if (!vale()) return;
    e.preventDefault(); e.stopPropagation();
    const c = donde(e); if (n.classList.contains(c)) return;
    limpiaDestinoBm(); n.classList.add(c);
    if (c === 'bm-dentro' && n.classList.contains('bm-folder')) abreCarpetaTimer = setTimeout(() => openFolderPop(it, n), 450);
  });
  n.addEventListener('dragleave', (e) => { if (!n.contains(e.relatedTarget)) limpiaDestinoBm(); });
  n.addEventListener('drop', (e) => {
    if (!vale()) return;
    e.preventDefault(); e.stopPropagation();
    const c = donde(e), m = bmEnMano, en = carpetaDe(it);
    if (c === 'bm-dentro') ponBm(m, it);
    else { const l = en ? en.children : bookmarks; ponBm(m, en, c === 'bm-antes' ? it : l[l.indexOf(it) + 1] || null); }
    bmEnMano = null; limpiaDestinoBm(); refrescaBm();
  });
}
// Soltar en el hueco de la barra o de una carpeta abierta: al final.
function destinoFinalBm(n, carpeta) {
  n.addEventListener('dragover', (e) => { if (bmEnMano && !(carpeta() && bmEnMano.type === 'folder')) e.preventDefault(); });
  n.addEventListener('drop', (e) => {
    if (!bmEnMano || (carpeta() && bmEnMano.type === 'folder')) return;
    e.preventDefault(); ponBm(bmEnMano, carpeta()); bmEnMano = null; limpiaDestinoBm(); refrescaBm();
  });
}
destinoFinalBm(els.bookmarksBar, () => null);
els.bookmarksBar.addEventListener('contextmenu', (e) => { e.preventDefault(); showCtxMenu(e.clientX, e.clientY, [{ label: 'Nueva carpeta…', icon: 'folder-plus', action: () => nuevaCarpeta() }, { label: 'Ver todos los marcadores', icon: 'bookmark', action: showBookmarkPage }]); });
function renderBookmarksBar() {
  els.bookmarksBar.innerHTML = '';
  // Sin marcadores la barra no aporta nada: quitarla en vez de dejar una franja
  // vacía de 32px bajo la navbar en todas las ventanas.
  els.bookmarksBar.classList.toggle('empty', !bookmarks.length);
  for (const it of bookmarks) {
    if (it.type === 'folder') { const btn = document.createElement('button'); btn.className = 'bm-folder'; btn.innerHTML = window.icon('folder') + `<span>${escapeHtml(it.name)}</span>`; btn.addEventListener('click', (e) => { e.stopPropagation(); if (folderPop?.carpeta === it) closeFolderPop(); else openFolderPop(it, btn); }); btn.addEventListener('contextmenu', (e) => menuDeCarpeta(e, it)); arrastrableBm(btn, it); els.bookmarksBar.appendChild(btn); }
    else els.bookmarksBar.appendChild(makeBmChip(it));
  }
}
function makeBmChip(b, vertical) {
  const el = document.createElement('button'); el.className = 'bookmark'; el.title = b.url + '  (clic central: segundo plano · clic derecho: opciones)';
  const img = document.createElement('img'); getTile(b.url).then((t) => { if (t?.icon) img.src = t.icon; else img.remove(); });
  const label = document.createElement('span'); label.textContent = b.title; el.append(img, label);
  el.addEventListener('click', () => navigateActive(b.url));
  el.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });   // si no, la rueda desplaza en vez de hacer clic
  el.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); openBackground(b.url); } });
  el.addEventListener('contextmenu', (e) => menuDeMarcador(e, b));
  arrastrableBm(el, b, vertical);
  return el;
}
let folderPop = null;
function openFolderPop(folder, anchor) { closeFolderPop(); folderPop = document.createElement('div'); folderPop.className = 'bm-folder-pop'; folderPop.carpeta = folder; destinoFinalBm(folderPop, () => folder); folder.children.forEach((b) => { const c = makeBmChip(b, true); c.addEventListener('click', closeFolderPop); folderPop.appendChild(c); }); document.body.appendChild(folderPop); const r = anchor.getBoundingClientRect(); folderPop.style.left = Math.max(8, Math.min(r.left, innerWidth - folderPop.offsetWidth - 8)) + 'px'; folderPop.style.top = (r.bottom + 4) + 'px';
  // Una carpeta importada tiene cientos: cabe en la ventana y el resto se alcanza con scroll.
  folderPop.style.maxHeight = (innerHeight - r.bottom - 16) + 'px';
}
function closeFolderPop() { folderPop?.remove(); folderPop = null; }
/* ===== Guardar: nombre y carpeta (Dosa, 2026-12-20) =====
   Como Opera y Chrome: el clic guarda ya, en la última carpeta usada, y abre
   este panel para cambiar el nombre o elegir otra. En una ya guardada, la edita. */
let bmEditado = null;
function cierraBmPop() {
  if (els.bmPop.classList.contains('hidden')) return;
  guardaNombreBm(); bmEditado = null;
  els.bmPop.classList.add('hidden'); els.navStar.classList.remove('open');
}
function guardaNombreBm() {
  const v = els.bmpopNombre.value.trim();
  if (bmEditado && v && v !== bmEditado.title) { bmEditado.title = v; refrescaBm(); }
}
function pintaCarpetasBm() {
  const en = carpetaDe(bmEditado);
  els.bmpopCarpetas.innerHTML = '';
  for (const f of [null, ...carpetasBm()]) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'bmpop-op'; b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(f === en)); b.carpeta = f;
    b.innerHTML = `<span class="bm-ic">${window.icon(f ? 'folder' : 'bookmark')}</span><span class="bmpop-tx">${escapeHtml(f ? f.name : 'Barra de marcadores')}</span><span class="bmpop-v">${window.icon('check')}</span>`;
    b.addEventListener('click', () => { if (carpetaDe(bmEditado) !== f) { ponBm(bmEditado, f); eligeCarpetaBm(f); } });
    els.bmpopCarpetas.appendChild(b);
  }
  els.bmpopCarpetas.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest' });
}
function eligeCarpetaBm(f) { store.set('naviris.bmUltima', f ? f.name : ''); refrescaBm(); pintaCarpetasBm(); }
els.navStar.addEventListener('click', (e) => {
  e.stopPropagation();
  if (bmEditado) { cierraBmPop(); return; }
  const tab = activeTab(); if (!tab || tab.kind !== 'web') return;
  cerrarPopsHerramientas();
  let b = findBookmark(tab.url);
  els.bmpopTit.textContent = b ? 'Editar marcador' : 'Marcador guardado';
  if (!b) {
    b = { type: 'link', title: tab.title || tab.url, url: tab.url };
    ponBm(b, carpetasBm().find((f) => f.name === store.get('naviris.bmUltima', '')) || null);
    refrescaBm();
  }
  bmEditado = b;
  els.bmpopNombre.value = b.title; els.bmpopNueva.reset();
  els.bmPop.classList.remove('hidden'); els.navStar.classList.add('open');
  pintaCarpetasBm();
  els.bmpopNombre.focus(); els.bmpopNombre.select();
});
els.bmpopListo.addEventListener('click', cierraBmPop);
els.bmpopNombre.addEventListener('keydown', (e) => { if (e.key === 'Enter') cierraBmPop(); });
els.bmpopQuitar.addEventListener('click', () => { const b = bmEditado; bmEditado = null; cierraBmPop(); if (b) { quitaBm(b); refrescaBm(); } });
els.bmpopNueva.addEventListener('submit', (e) => {
  e.preventDefault();
  const v = els.bmpopNueva.querySelector('input').value.trim(); if (!v || !bmEditado) return;
  let f = carpetasBm().find((x) => x.name.toLowerCase() === v.toLowerCase());
  if (!f) { f = { type: 'folder', name: v, children: [] }; bookmarks.push(f); }
  ponBm(bmEditado, f); els.bmpopNueva.reset(); eligeCarpetaBm(f);
});

/* Página de marcadores */
function showBookmarkPage() { tabs.forEach((t) => t.webview?.classList.remove('active')); els.hub.classList.remove('active'); hideAddonsPage(); hideDownloadsPage(); cierraNovedadesPagina(true); cierraCentro(true); els.bmPage.classList.remove('hidden'); els.bmPage.classList.add('active'); els.sbBookmarks.classList.add('open'); renderBookmarkTree(); }
function hideBookmarkPage() { els.bmPage.classList.remove('active'); els.bmPage.classList.add('hidden'); els.sbBookmarks.classList.remove('open'); }
let bmFilter = '';
function renderBookmarkTree() {
  if (!els.bmPage.classList.contains('active')) return;
  els.bmTree.innerHTML = ''; const f = bmFilter.toLowerCase();
  const matches = (b) => !f || (b.title || '').toLowerCase().includes(f) || (b.url || '').toLowerCase().includes(f);
  bookmarks.forEach((it, idx) => {
    if (it.type === 'folder') {
      const kids = it.children.filter(matches); if (f && !kids.length && !it.name.toLowerCase().includes(f)) return;
      const row = document.createElement('div'); row.className = 'bm-row bm-folder-row';
      row.innerHTML = `<span class="bm-ic bm-chev">${window.icon('chevron-down')}</span><span class="bm-ic">${window.icon('folder')}</span>`;
      const label = document.createElement('div'); label.className = 'bm-label'; label.innerHTML = `<div class="bm-t">${escapeHtml(it.name)}</div>`;
      const count = document.createElement('span'); count.className = 'bm-count'; count.textContent = it.children.length + ' elem.';
      const acts = document.createElement('div'); acts.className = 'bm-actions';
      const ren = document.createElement('button'); ren.title = 'Renombrar'; ren.innerHTML = window.icon('pencil-square'); ren.addEventListener('click', (e) => { e.stopPropagation(); renombraBm(it); });
      const del = document.createElement('button'); del.className = 'del'; del.title = 'Eliminar carpeta'; del.innerHTML = window.icon('trash');
      del.addEventListener('click', (e) => { e.stopPropagation(); borraCarpeta(it); });
      row.addEventListener('contextmenu', (e) => menuDeCarpeta(e, it)); arrastrableBm(row, it, true);
      acts.append(ren, del); row.append(label, count, acts);
      row.addEventListener('click', () => row.classList.toggle('collapsed'));
      els.bmTree.appendChild(row);
      const kidsWrap = document.createElement('div'); kidsWrap.className = 'bm-children';
      (f ? kids : it.children).forEach((b) => kidsWrap.appendChild(bmManagerRow(b))); els.bmTree.appendChild(kidsWrap);
    } else if (matches(it)) els.bmTree.appendChild(bmManagerRow(it));
  });
}
function bmManagerRow(b) {
  const row = document.createElement('div'); row.className = 'bm-row';
  const ic = document.createElement('span'); ic.className = 'bm-ic'; ic.innerHTML = window.icon('bookmark'); ponFavicon(ic, b.url);
  const label = document.createElement('div'); label.className = 'bm-label'; label.innerHTML = `<div class="bm-t">${escapeHtml(b.title)}</div><div class="bm-u">${escapeHtml(b.url)}</div>`;
  const acts = document.createElement('div'); acts.className = 'bm-actions';
  const ren = document.createElement('button'); ren.title = 'Renombrar'; ren.innerHTML = window.icon('pencil-square'); ren.addEventListener('click', (e) => { e.stopPropagation(); renombraBm(b); });
  const mv = document.createElement('button'); mv.title = 'Mover a una carpeta'; mv.innerHTML = window.icon('folder'); mv.addEventListener('click', (e) => { e.stopPropagation(); const r = mv.getBoundingClientRect(); menuMoverA(b, r.left, r.bottom + 4); });
  const del = document.createElement('button'); del.className = 'del'; del.title = 'Eliminar'; del.innerHTML = window.icon('trash'); del.addEventListener('click', (e) => { e.stopPropagation(); quitaBm(b); refrescaBm(); });
  acts.append(ren, mv, del); row.append(ic, label, acts);
  row.addEventListener('contextmenu', (e) => menuDeMarcador(e, b)); arrastrableBm(row, b, true);
  row.addEventListener('click', () => navigateActive(b.url)); return row;
}
els.bmNewfolder.addEventListener('click', () => nuevaCarpeta());
els.bmImport.addEventListener('click', async (e) => {
  e.stopPropagation();
  const avail = await window.navirisApp.importAvailable();
  const items = Object.entries(avail).filter(([, v]) => v.present).map(([key, v]) => ({ label: 'Desde ' + v.label, icon: 'arrow-down-tray', action: () => doImportBookmarks(key, v.label) }));
  if (!items.length) { toast('No se encontró Chrome/Brave/Edge con marcadores'); return; }
  const r = els.bmImport.getBoundingClientRect(); showCtxMenu(r.left, r.bottom + 4, items);
});
async function doImportBookmarks(key, label) {
  const r = await window.navirisApp.importBookmarks(key);
  if (!r.ok || !r.items || !r.items.length) { toast('No se pudo importar de ' + label); return; }
  const existing = new Set();
  bookmarks.forEach((it) => { if (it.type === 'link') existing.add(it.url); else if (it.type === 'folder') it.children.forEach((c) => existing.add(c.url)); });
  const fresh = r.items.filter((b) => !existing.has(b.url));
  if (!fresh.length) { toast('Ya tenías esos marcadores'); return; }
  bookmarks.unshift({ type: 'folder', name: 'Importados de ' + label, children: fresh.map((b) => ({ type: 'link', title: b.title, url: b.url })) });
  saveBm(); renderBookmarkTree(); renderBookmarksBar();
  toast(`${fresh.length} marcadores importados de ${label}`);
}
els.bmFilter.addEventListener('input', () => { bmFilter = els.bmFilter.value; renderBookmarkTree(); });
els.sbBookmarks.addEventListener('click', () => { if (els.bmPage.classList.contains('active')) { hideBookmarkPage(); activateTab(activeId); } else showBookmarkPage(); });
