// Solo para las pruebas: hace de Twitch entero (el canal de mentira, el inventario de drops y su API), para que la
// página oculta que los reclama no salga a internet. Lo carga arranca() con `electron -r`; la aplicación no lo conoce.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');
const CANAL = fs.readFileSync(path.join(__dirname, 'paginas', 'twitch-canal.html'));
const estado = { drop: '', rechaza: false, reclamados: [], inventarios: 0, consultas: 0 };   // rechaza: contesta como a un navegador falseado
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, client-id, content-type', 'Access-Control-Allow-Methods': 'GET, POST' };
const json = (o) => new Response(JSON.stringify(o), { headers: { ...CORS, 'Content-Type': 'application/json' } });
const pagina = (cuerpo) => new Response(cuerpo, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
const inventario = () => `<!doctype html><meta charset="utf-8"><title>Drops - Twitch</title>` + (estado.drop ? `<div class="inventory-max-width"><h3>${estado.drop}</h3><button>Claim Now</button></div>
<script>document.querySelector('button').addEventListener('click', () => fetch('https://gql.twitch.tv/reclama', { method: 'POST' }));</script>` : '');
app.on('session-created', (ses) => ses.protocol.handle('https', async (req) => {
  const u = new URL(req.url);
  if (u.hostname === 'www.twitch.tv') {
    if (u.pathname === '/drops/inventory') { estado.inventarios++; return pagina(inventario()); }
    return /^\/naviris-[\w-]+$/.test(u.pathname) ? pagina(CANAL) : new Response(null, { status: 404 });
  }
  if (u.hostname !== 'gql.twitch.tv') return ses.fetch(req, { bypassCustomProtocolHandlers: true });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (u.pathname === '/estado') return json(estado);
  if (u.pathname === '/pon') { for (const [k, v] of u.searchParams) estado[k] = k === 'rechaza' ? v === '1' : v; return json(estado); }
  if (u.pathname === '/reclama') { if (!estado.rechaza) { estado.reclamados.push(estado.drop); estado.drop = ''; } return json(estado); }
  const q = await req.json().catch(() => ({}));
  if (q.variables && q.variables.c) return json({ data: { channel: { self: { communityPoints: { balance: 1300, availableClaim: estado.rechaza ? { id: 'cofre' } : null } } } } });
  estado.consultas++;
  return json({ data: { currentUser: { inventory: { dropCampaignsInProgress: [{ timeBasedDrops: [{ id: '1', self: { dropInstanceID: 'uno', isClaimed: !estado.drop } }] }] } } } });
}));
