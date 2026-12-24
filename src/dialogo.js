/* El aviso de una ventanita emergente (ver dialogo.html y 'ventanita:dialogo-*'
   en main.js). Lo mismo que pinta pintaDialogo en las pestañas (renderer/avisos.js). */
(function () {
  const $ = (id) => document.getElementById(id);
  const d = window.naviDialogo.datos();
  if (!d) { window.naviDialogo.responde({ ok: false }); return; }
  if (d.tema === 'claro') document.documentElement.classList.add('claro');

  let host = d.origen || '';
  try { host = new URL(d.origen).hostname.replace(/^www\./, ''); } catch { /* sin origen */ }
  host = host || 'Esta página';
  const externo = d.tipo === 'externo', cert = d.tipo === 'certificado';
  $('tit').textContent = cert ? '¿Enseñar tu certificado a ' + d.sitio + '?' : externo ? '¿Abrir ' + d.aplicacion + '?' : host + ' dice';
  $('texto').textContent = cert ? 'Esta web pide tu certificado digital, que dice quién eres: suele llevar tu nombre y tu DNI. Enséñalo solo si es una web oficial o de confianza.' : externo ? host + ' quiere abrir este enlace fuera de Naviris.' : d.texto;
  $('texto').classList.toggle('oculto', !externo && !cert && !d.texto);
  $('url').textContent = externo ? d.texto : '';
  $('url').classList.toggle('oculto', !externo);
  $('valor').classList.toggle('oculto', d.tipo !== 'prompt');
  $('valor').value = d.tipo === 'prompt' ? (d.valor || '') : '';
  // Como Chrome y como en las pestañas: la casilla sale a partir del segundo aviso del documento.
  $('silencio').classList.toggle('oculto', externo || cert || (d.avisos || 0) < 2);
  $('cancelar').classList.toggle('oculto', d.tipo === 'alert');
  $('aceptar').textContent = cert ? 'Enseñar' : externo ? 'Abrir' : 'Aceptar';
  // La lista para elegir certificado, como pintaCertificados (renderer/avisos.js).
  const elegido = () => $('certs').querySelector('input:checked');
  if (cert) {
    $('cancelar').textContent = 'No enseñar ninguno';
    $('certs').classList.remove('oculto');
    for (const c of d.certificados) {
      const fila = document.createElement('label'), radio = document.createElement('input'), t = document.createElement('span'), n = document.createElement('b'), q = document.createElement('small');
      radio.type = 'radio'; radio.name = 'cert'; radio.value = c.i;
      n.textContent = c.nombre; q.textContent = [c.emisor && 'De ' + c.emisor, c.hasta && (c.caducado ? 'caducó el ' : 'hasta el ') + new Date(c.hasta).toLocaleDateString('es-ES')].filter(Boolean).join(' · ');
      t.append(n, q); fila.append(radio, t); $('certs').append(fila);
    }
    // El botón que toca, en color: «No enseñar ninguno» y, al marcar uno, «Enseñar».
    const mira = () => { const falta = !elegido(); $('aceptar').disabled = falta; $('aceptar').classList.toggle('primario', !falta); $('cancelar').classList.toggle('primario', falta); };
    $('certs').addEventListener('change', mira); mira();
  }

  let hecho = false;
  const responde = (ok) => {
    if (hecho || (cert && ok && !elegido())) return;
    hecho = true;
    window.naviDialogo.responde({ ok, valor: cert ? (ok ? elegido().value : null) : d.tipo === 'prompt' ? $('valor').value : null, silenciar: $('silenciar').checked });
  };
  $('aceptar').addEventListener('click', () => responde(true));
  $('cancelar').addEventListener('click', () => responde(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); responde(d.tipo === 'alert'); }
    else if (e.key === 'Enter' && e.target !== $('cancelar')) { e.preventDefault(); responde(true); }
  });
  const foco = cert ? $('cancelar') : d.tipo === 'prompt' ? $('valor') : $('aceptar');
  foco.focus();
  if (d.tipo === 'prompt') $('valor').select();
})();
