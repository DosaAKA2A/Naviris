# Enlace Naviris: protocolo (versión 1)

Une los aparatos de una misma cuenta Naviris en vivo: pestañas abiertas, enviar enlaces, texto y archivos, mando a distancia y seguir un video en otro aparato.

Servidor: `https://naviris-enlace.studio-iris2026.workers.dev` (WebSocket en `wss://…/ws`). Usa las sesiones de la cuenta (mismo token que naviris-account).

## Cifrado

- Clave de grupo **K**: 32 bytes al azar, creada por el primer ordenador. Solo pasa de un aparato a otro por el QR (o el código de texto). **El servidor nunca la ve.** Entrar con correo y contraseña no la da: hay que escanear el QR.
- Todo `c` e `info` es `base64( iv(12) || AES-256-GCM(texto) || tag(16) )`. El texto es JSON en UTF-8.
- AAD (UTF-8): `naviris-enlace:1|<de>|<t>`, con `<de>` = id del aparato que envía y `<t>` = tipo del sobre (`info`, `estado` o `msg`).
- Lo que no se pueda descifrar se ignora sin avisar.
- Id de aparato: 16 bytes al azar en hex (32 caracteres), fijo por instalación.

## Vincular

1. El ordenador (con sesión) pide `POST /par/nuevo` con `Authorization: Bearer <token>` → `{ok, codigo, caduca}`. Un solo uso, 3 minutos.
2. Enseña un QR con `naviris://vincular?c=<codigo>&k=<K en base64url sin =>`. El mismo texto vale para copiar y pegar en otro ordenador.
3. El otro aparato **pide confirmación** (el enlace puede venir de cualquier app o web), hace `POST /par/canjear {codigo}` → `{ok, token, email}`, guarda la sesión y K cifradas y abre el WebSocket. Si manda además `Authorization: Bearer <su sesión anterior>`, esa sesión se cierra.
   Dentro de una página web, `naviris://` no se abre nunca.

## WebSocket

`GET /ws?d=<id>&tipo=pc|movil`, con `Sec-WebSocket-Protocol: naviris-enlace, tok.<token>`. Contesta con el protocolo `naviris-enlace`.
401 = sesión no válida (justo tras vincular puede tardar: reintentar durante 1 minuto). Cierre 4001 = este aparato se ha quitado: borrar sesión y K. Cierre 4002 = se conectó otra copia con el mismo id: no reconectar.
Vigía: enviar el texto `ping` cada 30 s, llega `pong`. Reconexión: 1, 2, 5, 10, 30 s y luego cada 60 s, y al volver la red.

Del aparato al servidor (JSON, máximo 900 KB):

| mensaje | qué hace |
|---|---|
| `{t:'hola', info}` | lo primero al conectar. `info` cifra `{nombre, tipo, version}` |
| `{t:'estado', c}` | lo último de este aparato; el servidor guarda solo el último y lo reparte |
| `{t:'msg', para, id, guardar, c}` | a un aparato (`para` = id) o a todos (`*`). Con `guardar:true` espera hasta 7 días si está apagado (64 KB y 50 mensajes por aparato) |
| `{t:'ok', ids:[…]}` | recibidos los mensajes guardados: el servidor los borra |
| `{t:'olvidar', d}` | quita un aparato de la cuenta y cierra su sesión |

Del servidor al aparato:

| mensaje | cuándo |
|---|---|
| `{t:'lista', tu, aparatos:[{d, tipo, info, online, visto, estado}]}` | tras `hola` (sin contarte a ti) |
| `{t:'aparato', d, tipo, info, online, visto}` | otro aparato entra, sale o cambia |
| `{t:'fuera', d}` | otro aparato se ha quitado |
| `{t:'estado', de, c}` | |
| `{t:'msg', de, id, c, guardado}` | con `guardado:true` hay que contestar `ok`; puede llegar repetido: descartar por `id` |
| `{t:'entregado' \| 'guardado' \| 'sin', id}` | respuesta a tu `msg` (`sin`: apagado y sin `guardar`) |

## Contenido cifrado

Estado: `{pestanas:[{id,u,t,act}], medio, ts}` — máximo 100 pestañas, solo http(s); **nunca** las privadas ni las de espacios protegidos. `medio` = `{id,tit,sitio,u,pos,dur,pausa,vol,mudo}` o null (`pos` y `dur` en segundos, `vol` 0–1). Se manda al cambiar, como mucho cada 2 s; quien lo recibe calcula por dónde va con `ts` (ms) si no está en pausa.

Mensajes, `{k, ts, …}`:

| k | campos | guardar | qué hace quien lo recibe |
|---|---|---|---|
| `enlace` | `u, t` | sí | aviso y abrir la pestaña (solo http/https) |
| `texto` | `x` (máx. 20 000) | sí | aviso con «Copiar» |
| `orden` | `a, tab?, v?, u?` | no | `play`, `pausa`, `salta` (v = ± segundos), `ir` (v = segundo), `vol` (v = 0–1), `mudo` (v = true/false), `activar`, `cerrar`, `abrir` (u). Se ignora con más de 60 s o si el usuario apagó «Permitir control» |
| `pide-seguir` | `tab` | no | contesta `seguir` con la posición de ahora y pausa aquí |
| `seguir` | `u, t, pos` | sí | abre la página y pone el video en `pos` |
| `archivo-ini` | `aid, nombre, mime, tam, n` | no | prepara la descarga (máximo 100 MB) |
| `archivo-trozo` | `aid, i, b` (base64 de hasta 256 KB) | no | |
| `archivo-ok` | `aid, i` | no | confirma el trozo i; el que envía no adelanta más de 6 |
| `archivo-fin` | `aid, sha256` | no | comprueba la huella y guarda en Descargas; nunca se abre solo |
| `archivo-no` | `aid, motivo` | no | cancelado por cualquiera de los dos |

El nombre de un archivo recibido se limpia siempre (sin rutas ni caracteres prohibidos) y no pisa uno existente.
