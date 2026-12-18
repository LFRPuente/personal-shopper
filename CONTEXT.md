# Project Context

This file is the current project context and working agreement. Recent dated notes override older operational references.

## Continuidad obligatoria entre chats (acuerdo del 2026-11-17)

- Al terminar cada tarea o bloque de trabajo, y antes de la respuesta final, actualizar este archivo y guardar un resumen fechado en MemPalace (`docker/personal_shopper`), sin esperar otro recordatorio del usuario. Verificar ambas escrituras; informar cualquier fallo.
- El cierre debe incluir decisiones, cambios, verificaciones, commit/versiones realmente comprobadas, estado de PS y Dev, pendientes y siguiente paso. No registrar secretos ni datos personales de clientes.
- Al abrir otro chat, leer `AGENTS.md`, este contexto y las guías del proyecto; consultar el último cierre y los pendientes en MemPalace y contrastarlos con el estado real antes de actuar. No suponer que se transfirió todo el historial automáticamente.
- La continuidad se mantiene mediante escrituras explícitas del agente, no mediante una sincronización automática de todo el chat. Estas notas no requieren desplegar ni crear un commit posterior al release que rompa la igualdad de versiones; incorporarlas al próximo commit de trabajo cuando corresponda.

### Título dinámico «Historial de <Nombre>» en enlaces compartidos (2026-12-17 noche) — publicado en PS (`3ea4ef2`)

- Publicado en PS el 2026-12-17 (~22:54 CST) con autorización del usuario: release `3ea4ef2`, también en GitHub `origin/main`. Sin migraciones nuevas.
- Respaldo previo y reversión: `/Users/homeserver/backups/personal-shopper-prod/release-20261218T045411Z/` (dump custom 349 entradas TOC, `.env`, conteos) con copia idéntica SHA-256 en `/Volumes/HDD_ORANGE4TB/Backup_Docker_DB/files/personal-shopper-releases/prod/release-20261218T045411Z/`; imágenes previas `personal-shopper-{backend,frontend}:before-release-f628a4c`.
- Despliegue en PS: solo se recrearon `backend` y `frontend` (`--no-deps`), dejando `postgres`, `redis` y `warehouse-reminders` intactos.
- Verificación en PS: conteos exactos de las 11 tablas 100 % idénticos; local `HEAD`, `origin/main`, frontend PS y frontend Dev en `3ea4ef2` con todos los assets idénticos antes de apagar Dev; vista previa verificada en vivo en PS con `WhatsApp/2.23.20.0` (`<title>Historial de Nina</title>`, `og:title="Historial de Nina"`, `og:description="Revisa tus compras y envíos"`, `og:image` icono blanco) y con `Firefox/67.7` gzip + `?focus_shipment_id=195` (`Revisa los productos de tu envío`), raíz `/` conserva `Compratelo con Pao`; monitor PS `[OK]` (web 200, API 401, 9/100 conexiones). Dev apagado (4 contenedores detenidos, volúmenes intactos).
- Pendientes: ninguno de despliegue; solo revisar el sábado 19-dic que el primer aviso automático de bodega del viernes 18-dic 21:00 haya salido bien. Nota local sin commit extra para mantener paridad en `3ea4ef2`.
- Detalle técnico (`3ea4ef2`):
- Motivación: al pegar un enlace `g02u.link/...` en WhatsApp, la vista previa mostraba «Compratelo con Pao» porque `/share/*` devolvía el `index.html` estático. Además, en logs de PS se observó que WhatsApp usa tanto `WhatsApp/2.23.20.0` como un User-Agent `Mozilla/5.0 ... Firefox/67.7`, por lo que filtrar por User-Agent no bastaba.
- Solución universal (sin depender de User-Agent):
  - Backend (`backend/api/views.py`, `backend/api/urls.py`): nuevo endpoint de solo lectura `GET /api/public/share-meta/` que recibe `X-Original-URI`, busca el enlace activo (`ClientHistoryShareLink` o `ShipmentShareLink`) sin tocar `last_accessed_at`, limpia los dígitos y signos del nombre del cliente (`clean_client_display_name`) y devuelve siempre HTTP 200 con encabezados ASCII HTML-escaped `X-Share-Title: Historial de <Nombre>` (fallback `Historial`) y `X-Share-Description` (`Revisa tus compras y envíos` o `Revisa los productos de tu envío` si lleva `focus_shipment_id` o es `/share/shipment/`).
  - Frontend / nginx (`frontend/index.html`, `frontend/nginx.conf`, `frontend/src/components/PublicClientShareView.jsx`): `index.html` incorpora etiquetas `og:title`, `og:description`, `og:image` (`apple-touch-icon.png?v=20261216`) y `twitter:card`. En `/share/(client|shipment)/...`, nginx ejecuta `auth_request /_share_meta` + `sub_filter` para sustituir `<title>`, `og:title` y `og:description` en el HTML real antes de enviarlo (funciona con y sin gzip, para cualquier crawler o navegador). `PublicClientShareView.jsx` también actualiza `document.title` en el navegador. La app principal `/` sigue mostrando «Compratelo con Pao».
- Verificación: **99 / 99 pruebas Django** (1 nueva en `test_shortlinks.py`) + **59 / 59 pruebas Node** + ESLint + build Vite. En Dev en vivo (`3ea4ef2`): probado con `WhatsApp/2.23.20.0`, `Mozilla/5.0 Firefox/67.7` con `--compressed` (gzip), enlace con `?focus_shipment_id=`, token inválido (`Historial`) y raíz `/` (`Compratelo con Pao`).
- Pendiente: autorización del usuario para promover `3ea4ef2` a PS y apagar Dev.

### Creación automática de enlace de historial al crear cliente (2026-12-17 tarde) — publicado en PS (`f628a4c`)

- Publicado en PS el 2026-12-17 (~16:36 CST) con autorización del usuario: release `f628a4c`, también en GitHub `origin/main`. Sin migraciones nuevas.
- Respaldo previo y reversión: `/Users/homeserver/backups/personal-shopper-prod/release-20261217T223612Z/` (dump custom 349 entradas TOC, `.env`, snapshot de los 95 tokens activos previos) con copia idéntica SHA-256 en `/Volumes/HDD_ORANGE4TB/Backup_Docker_DB/files/personal-shopper-releases/prod/release-20261217T223612Z/`; imágenes previas `personal-shopper-{backend,frontend}:before-release-81be7d1`.
- Despliegue y backfill en PS: se recrearon `backend` y `frontend` (`--no-deps`), dejando `postgres`, `redis` y `warehouse-reminders` intactos. Se ejecutó `python manage.py ensure_client_share_links` → `total=117, ya_tenian=95, creados=22`; comprobado después `pendientes=0` y **0 tokens previos modificados/perdidos**.
- Verificación: local `HEAD`, `origin/main`, frontend PS y frontend Dev en `f628a4c` con todos los assets 100 % idénticos antes de apagar Dev; monitor de salud PS `[OK]` (web 200, API 401, 12/100 conexiones Postgres). Dev apagado (4 contenedores detenidos, volúmenes intactos).
- Pendientes: ninguno de despliegue; solo revisar el sábado 19-dic que el primer aviso automático de bodega del viernes 18-dic 21:00 haya salido bien. Nota local sin commit extra para mantener paridad en `f628a4c`.
- Detalle técnico (`f628a4c`):
  - `ClientViewSet.perform_create` (`backend/api/views.py`) llama a `get_or_create_client_history_link(client, self.request.user)` al crear cualquier cliente nuevo, para que Chatwoot (`gemini-panel.py`) encuentre su enlace de inmediato sin esperar a oprimir el botón de copiar. También actualiza `token_hash` si existiera un registro con `public_token` vacío.
  - Nuevo comando idempotente `python manage.py ensure_client_share_links [--dry-run]` (`backend/api/management/commands/ensure_client_share_links.py`) para generar enlaces solo a los clientes que no tienen uno activo, sin tocar los enlaces ya existentes.
- Revisión de pendientes actuales:
  - **PS (producción):** 117 clientas en total → **95** ya tienen enlace activo, **22 pendientes** (ninguna con fila rota/inactiva).
  - **Dev:** 95 clientas en total → 79 con enlace activo, 16 pendientes (`--dry-run` verificado).
- Verificación: **98 / 98 pruebas Django** en verde (2 nuevas en `test_shortlinks.py`) + `makemigrations --check` limpio; prueba en vivo en Dev creando cliente temporal vía `POST /api/clients/` → enlace activo creado al instante y `GET /api/public/client-share/<token>/` `200` (cliente temporal eliminado al terminar).
- Pendiente: autorización del usuario para promover `f628a4c` a PS, correr `python manage.py ensure_client_share_links` en PS para crear los 22 enlaces faltantes (sin tocar los 95 existentes) y apagar Dev.

### Enlaces cortos con Kutt (`g02u.link`) en Envíos y Recordatorios (2026-12-17 tarde) — publicado en PS (`81be7d1`)

- Publicado en PS el 2026-12-17 (~16:25 CST) con autorización del usuario: release `81be7d1` (`4143019`, `81be7d1`), también en GitHub `origin/main`. Sin migraciones nuevas.
- Respaldo previo y reversión: `/Users/homeserver/backups/personal-shopper-prod/release-20261217T222434Z/` (dump custom 349 entradas TOC, `.env`, conteos) con copia idéntica SHA-256 en `/Volumes/HDD_ORANGE4TB/Backup_Docker_DB/files/personal-shopper-releases/prod/release-20261217T222434Z/`; imágenes previas `personal-shopper-{backend,frontend}:before-release-d8f68a0`.
- Despliegue en PS: se agregó `KUTT_API_URL`, `KUTT_API_KEY` (misma clave que Chatwoot `gemini-panel.py`) y `KUTT_TIMEOUT=3` a `.env` de PS; se recrearon `backend`, `frontend` y `warehouse-reminders` (`--no-deps`), conservando `postgres` y `redis` intactos.
- Verificación en PS: conteos exactos de las 11 tablas 100 % idénticos antes/después; local `HEAD`, `origin/main`, frontend PS y frontend Dev verificados en `81be7d1` con todos los assets idénticos antes de apagar Dev; `backend` y `warehouse-reminders` con `PUBLIC_SHARE_BASE_URL=https://ps.servidorfs.com` y `KUTT_API_URL`/`KUTT_API_KEY` cargadas; `warehouse-reminders` listo sin enviar mensajes; monitor de salud `[OK]` (web 200, API 401, 7/100 conexiones Postgres).
- Dev apagado (4 contenedores detenidos, volúmenes intactos) y eliminados 3 enlaces de prueba de `dev.servidorfs.com` en Kutt (`QEH162`, `Bfw163`, `W5pWEs`) + su caché en Redis (`0` enlaces de dev restantes en Kutt).
- Pendientes: ninguno de despliegue; solo revisar el sábado 19-dic que el primer aviso automático de bodega del viernes 18-dic 21:00 haya salido bien (ahora ya con enlace corto `g02u.link`). Nota local sin commit extra para mantener paridad en `81be7d1`.
- Detalle técnico (`4143019`, `81be7d1`):
  - `backend/api/shortlinks.py`: acorta enlaces contra Kutt local (`KUTT_API_URL=http://host.docker.internal:8096/api/v2/links`, `KUTT_TIMEOUT=3s`) usando la misma `KUTT_API_KEY` de `compratelo-agent/.secrets/kutt-apikey` y `reuse: true`. Si Kutt falla, tarda o no está configurado, cae automáticamente al enlace largo sin bloquear nada.
  - Enlaces de **envío** (Cierre de cajita por WhatsApp + Copiar enlace del envío): `POST /api/client-share-links/` acepta `focus_shipment_id` y solicita `customurl` de **3 letras aleatorias mayús/minús + ID de envío** (ej. `g02u.link/LgK163`, 140,608 combinaciones por envío, reintento hasta 3 veces si colisiona). Con `reuse: true` en Kutt (verificado en `links.handler.js`), si ese enlace ya existe devuelve exactamente el mismo sin crear duplicados.
  - Enlaces de **historial del cliente** (Recordatorio de bodega >30/32 días manual y automático en `warehouse_reminders.py`, y Copiar enlace del cliente): usan el mismo `target` (`.../share/client/<token>/`) y `reuse: true` con la misma clave Kutt que `gemini-panel.py` en Chatwoot, así que comparten exactamente el mismo enlace corto `g02u.link` sin duplicarlo.
  - `docker-compose.yml`: pasa `PUBLIC_SHARE_BASE_URL`, `KUTT_API_URL`, `KUTT_API_KEY`, `KUTT_TIMEOUT` y `extra_hosts: host.docker.internal:host-gateway` a `backend` (y por herencia a `warehouse-reminders`). Corregido el detalle de que antes `PUBLIC_SHARE_BASE_URL` no se pasaba al contenedor (ahora Dev apunta a `dev.servidorfs.com` y PS a `ps.servidorfs.com`).
  - Frontend (`useClientsDomain.js`, `useShipmentWhatsApp.js`): pasan `focusShipmentId` a `/client-share-links/` y respetan `share_url` acortado sin agregarle query string.
- Pruebas verificadas: **96 pruebas Django** (7 nuevas en `test_shortlinks.py`) + `makemigrations --check` limpio (sin migraciones nuevas) + **59 pruebas Node** + build Vite. En Dev contra Kutt real: 1.ª y 2.ª llamada devolvieron exactamente el mismo `g02u.link/LgK163` (envío) y `g02u.link/9y5CCS` (historial), redirección `302` verificada hacia `https://dev.servidorfs.com/share/client/.../?focus_shipment_id=163`, fallback por caída de Kutt verificado, y enlaces de prueba borrados de Kutt.
- Estado actual: Dev encendido en `81be7d1` (con `KUTT_API_*` en `dev.env`) listo para probar en `dev.servidorfs.com`; PS y `origin/main` sin tocar en `d8f68a0` (`[OK]`).
- Pendiente: revisión del usuario en Dev y autorización para promover a PS (al promover a PS, agregar `KUTT_API_URL`/`KUTT_API_KEY` a `.env`, respaldo PS, push a `origin/main`, recrear `backend`, `frontend` y `warehouse-reminders` de PS para que el aviso del viernes ya salga con `g02u.link`, verificar y apagar Dev).

### Bloque completo de optimizaciones (1 a 5) + palomita WhatsApp en Envíos (2026-12-17) — publicado en PS (`d8f68a0`)

- Publicado en PS el 2026-12-17 (~08:43 CST) con autorización explícita del usuario: release `d8f68a0` (`a190485`..`d8f68a0`), también en GitHub `origin/main`.
- Respaldo previo y reversión: `/Users/homeserver/backups/personal-shopper-prod/release-20261217T144226Z/` (dump custom 349 líneas TOC, `.env`, conteos) con copia idéntica verificada por SHA-256 en `/Volumes/HDD_ORANGE4TB/Backup_Docker_DB/files/personal-shopper-releases/prod/release-20261217T144226Z/`; imágenes previas etiquetadas `personal-shopper-{backend,frontend}:before-release-78b421a`.
- Despliegue en PS: solo se recrearon `backend` y `frontend` (`./scripts/ps-up.sh --no-deps backend frontend`); `postgres`, `redis` y `warehouse-reminders` conservaron sus contenedores intactos. Se aplicó únicamente la migración aditiva `0057_shipment_whatsapp_sent_at`.
- Verificación en PS:
  - Conteos exactos de las 11 tablas 100 % idénticos antes/después (`clients=115`, `missions=174`, `products=2802`, `receipts=782`, `payments=894`, `payment_entries=1232`, `shipments=162`, `shipment_evidence=297`, `expenses=163`, `stores=78`, `users=6`).
  - Paridad de API (SHA-256 idéntico antes/después con gzip): `/api/clients/` (4782→432 KB, 647 ms), `/api/shoppings/` (3605→295 KB, 360 ms), `/api/payments/` (1338→196 KB, 227 ms), `/api/stores/` (8 ms), `/api/expenses/` (9 ms), `/api/shipments/?page=1` (32 ms, idéntico + nuevo campo `whatsapp_sent_at`); `/api/receipts/` (262 ms, 241 KB gzip) y `/api/products/` (432 ms, 259 KB gzip).
  - Paridad de versiones: local `HEAD`, `origin/main`, estampa frontend PS y estampa frontend Dev verificados en `d8f68a0` con todos los assets frontend 100 % idénticos antes de apagar Dev.
  - Seguridad y runtime: `backend` corre como `appuser` (UID 1000) con 2 workers `uvicorn` + `psycopg-pool`; `frontend` corre como `nginx` (UID 101) en puerto 80 montando `/Volumes/Seagate20TB/personal_shopper_media/ps` en `/var/www/media:ro`. Fotos y miniaturas existentes servidas directo por nginx (0 hits al backend, caché 30 días, `nosniff`, CSP sandbox); `.json` y `._*` bloqueados con 404. WebSocket anónimo 403, autenticado 101 vía nginx→uvicorn.
- Dev apagado tras verificar paridad (4 contenedores detenidos con `docker stop`, volúmenes intactos). Para volver a usarlo: `./scripts/dev-up.sh`.
- Monitor automático activado: LaunchAgent `~/Library/LaunchAgents/com.servidorfs.personal-shopper.vigia.plist` (cada 20 min, vía `/opt/homebrew/bin/python3` + `/Users/homeserver/backups/personal-shopper-prod/ps-vigia-runner.py`, log en `/Users/homeserver/backups/personal-shopper-prod/ps-vigia.log`). Vigila contenedores, HTTP 200/401, % conexiones Postgres y respaldo diario + fotos en `HDD_ORANGE4TB`; avisa por WAHA local solo ante fallas (enfriamiento 2 h) y recuperación. Verificado `[OK]` con salida `0`.
- Pendientes: ninguno de implementación. Recordar revisar el sábado 19-dic que el primer aviso automático de bodega del viernes 18-dic 21:00 (`warehouse-reminders`, sin tocar) haya salido bien. Nota local sin commit posterior para mantener paridad exacta con `d8f68a0`.
- Detalle técnico del bloque (`a190485`..`d8f68a0`):
  1. **Palomita de WhatsApp en Envíos (`a190485`):** columna aditiva `Shipment.whatsapp_sent_at` (migración `0057_shipment_whatsapp_sent_at`, nullable, `editable=False`), guardada en `POST /api/whatsapp/send-text/` al confirmar WAHA, con aviso por WebSocket, reenvío permitido, excluida de enlaces públicos.
  2. **Opt 1 — API y serialización (`25cc265`):** serialización directa en `ProductItemNestedSerializer`, `ShoppingPaymentSerializer`, `ShoppingPaymentProductSerializer`, `ShoppingPaymentEntrySerializer` + `defer`/`only` en querysets anidados; `ReceiptViewSet` y `ProductItemViewSet` usan `get_receipt_queryset` / `ProductItemNestedSerializer` en `list`. Gzip nivel 5 en `frontend/nginx.conf`.
     - Resultados medidos en Dev (SHA-256 **100 % idéntico** en `/api/clients/`, `/api/shoppings/`, `/api/shipments/?page=1`, `/api/payments/`, `/api/stores/`, `/api/expenses/`):
       - `/api/clients/`: 1060→492 ms (backend) / 3925 KB→356 KB por red (gzip).
       - `/api/shoppings/`: 643→315 ms / 2931 KB→240 KB por red (gzip).
       - `/api/receipts/`: 4396 ms / 29.7 MB / ~8300 consultas → 285 ms / 2.39 MB (197 KB gzip) / 4 consultas.
       - `/api/products/`: 1288 ms / 36.5 MB / ~500 consultas → 281 ms / 2.76 MB (210 KB gzip) / 3 consultas.
  3. **Opt 2 — Fotos servidas directo por nginx (`25cc265`, `b595830`, `f737f70`, `d8f68a0`):** volumen media montado `:ro` en `frontend` (`/var/www/media`, actualizado también en `docker-compose.local.yml` para Dev y PS). `/media/` y `/media/thumbs/` se sirven directo desde nginx con `Cache-Control: public, max-age=2592000`, `nosniff`, CSP sandbox y bloqueo 404 a dotfiles (`._*`) y `.json` tanto en nginx como en `backend/backend/urls.py`. Miniaturas faltantes caen una vez a `@backend_media` (`serve_thumbnail`), que ahora devuelve `FileResponse(io.BytesIO(...))` y usa temporales por PID/hilo (evita carrera en ExFAT/VirtioFS y entre workers). Verificado: 1.ª petición 200 (1 hit a Django), 2.ª petición 200 con 0 hits a Django.
  4. **Opt 3 y 5 — Multiproceso ASGI + pool de Postgres (`25cc265`):** `uvicorn[standard]==0.34.0` con `BACKEND_WORKERS=2` (respaldado por `CHANNEL_LAYER_BACKEND=redis`; si no es `redis`, `backend/entrypoint.sh` fuerza 1 worker) y pool nativo `psycopg-pool==3.2.6` en Django (`CONN_MAX_AGE=0`, `min_size=2`, `max_size=12`, `max_idle=240s` < `idle_session_timeout=5min`). En `warehouse-reminders` se fuerza `DB_POOL_ENABLED=false`.
     - Verificado en Dev: WebSocket anónimo 403, autenticado 101 vía nginx→uvicorn con broadcast entre procesos vía Redis; carga de 1200 peticiones mixtas (60 concurrentes) = 1200×200 en 4.99 s (241 req/s), 12 listas pesadas en paralelo = 12×200 en 3.38 s; conexiones Postgres acotadas a pico 25; RAM backend tras carga 577 MiB / 1.5 GiB; nginx 9 MiB.
  5. **Opt 4 — Refactor `App.jsx`, contenedores sin `root` y monitor (`25cc265`):**
     - `App.jsx` reducido en 825 líneas (8269→7444) extrayendo `frontend/src/productPricing.js`, `frontend/src/breakdownTemplate.js` y `frontend/src/components/PublicClientShareView.jsx` (carga diferida `17.8 kB`, ESLint limpio).
     - Contenedores sin `root`: backend corre como `appuser` (UID 1000), frontend corre como `nginx` (UID 101) con `cap_net_bind_service` en puerto 80 (NPM no requiere cambios). Lectura/escritura en `/app/media` sobre Seagate20TB verificada como no-root.
     - Monitor `scripts/health-and-backup-check.py` (contenedores, HTTP 200/401, % conexiones Postgres, frescura de respaldo diario y fotos en `HDD_ORANGE4TB`, alertas opcionales por WAHA con enfriamiento y recuperación). Probado contra Dev y PS (solo lectura), ambos `[OK]`.
- Pruebas verificadas en `d8f68a0`: `makemigrations --check --dry-run` limpio; **89 pruebas Django** en verde (Postgres temporal `172.16.199.0/24`, eliminado); **59 pruebas Node** en verde; build Vite limpio.
- Estado actual de entornos:
  - Local HEAD y Dev: `d8f68a0` (Dev encendido con 4 servicios para revisión en `dev.servidorfs.com`; `warehouse-reminders` apagado en Dev; migración `0057` aplicada en Dev; esta nota local en `CONTEXT.md` sin commit posterior).
  - GitHub `origin/main` y PS: sin tocar, en `78b421a` (5 servicios PS corriendo, incluido `warehouse-reminders`).
- Pendiente para mañana (requiere autorización del usuario):
  1. Revisión del usuario en Dev (`dev.servidorfs.com`).
  2. Si aprueba (`deploy dev to ps`): incorporar esta nota o mantener paridad, respaldo completo de PS (+ copia en `HDD_ORANGE4TB`) y etiquetas de imágenes previas, push a `origin/main`, desplegar PS (aplica migración aditiva `0057` y monta `/var/www/media:ro` vía `docker-compose.local.yml`), verificar paridad/API/WS/fotos, y apagar Dev.
  3. Opcional: activar `LaunchAgent` periódico para `scripts/health-and-backup-check.py --target ps --notify` si el usuario aprueba las variables WAHA de alerta.

### Palomita compartida de WhatsApp en Envíos (2026-12-16) — en Dev, pendiente de autorización para PS

- Problema reportado: al enviar el enlace del envío por WhatsApp desde el botón de Envíos, los mensajes sí llegaban (confirmados en Chatwoot y `200 ok: true` en logs), pero la palomita desaparecía o no se veía en otro dispositivo/navegador/icono de iPhone porque antes solo se guardaba en `localStorage` (`shipment_whatsapp_sent_ids`).
- Cambio implementado en commit local `a190485` (Dev):
  - Backend: campo aditivo `Shipment.whatsapp_sent_at` (migración `0057_shipment_whatsapp_sent_at`, nullable, `editable=False`); expuesto en `ShipmentListSerializer` e `InternalShipmentSerializer`, excluido de `ShipmentSerializer` y `PUBLIC_HIDDEN_SHIPMENT_FIELDS` (nunca viaja a enlaces públicos). `POST /api/whatsapp/send-text/` acepta `shipment_id` opcional, guarda `whatsapp_sent_at` tras confirmación `ok: true` de WAHA (sin bloquear reenvíos y sin tocar `updated_at`), y avisa en tiempo real con `broadcast_update('shipments', action='updated', object_id=shipment.id)`.
  - Frontend: `useShipmentWhatsApp.js` envía `shipment_id` y actualiza `shipments` al instante; `isShipmentWhatsAppSent` lee `shipment.whatsapp_sent_at` (y mantiene respaldo compatible con `localStorage` previo); `App.jsx` pasa `setShipments`; `ShipmentsSection.jsx` usa `isShipmentWhatsAppSent`.
- Verificación: `makemigrations --check --dry-run` limpio; 84 pruebas Django (incluidas 4 nuevas en `test_shipment_whatsapp_sent.py`) contra Postgres temporal aislado (`172.16.199.0/24`, eliminado al terminar); 52 pruebas Node (incluidas 3 nuevas en `useShipmentWhatsApp.test.mjs`); build Vite limpio.
- Estado actual de entornos:
  - Local HEAD: `a190485` (con esta nota local en `CONTEXT.md` sin commit posterior).
  - Dev: encendido con los 4 servicios (`postgres`, `redis`, `backend`, `frontend`; sin `warehouse-reminders`), migración `0057` aplicada, estampa frontend `a190485`, web 200, API anónima 401, `/api/shipments/` y detalle devolviendo `whatsapp_sent_at`, Postgres `idle_session_timeout=5min`.
  - GitHub `origin/main` y PS: sin tocar, siguen en `78b421a` (los 5 servicios de PS arriba, incluido `warehouse-reminders`).
- Pendiente: revisión del usuario en Dev (`dev.servidorfs.com`) y autorización explícita para promover a PS (respaldo previo de PS, push a `origin/main`, aplicar migración `0057` en PS, reconstruir backend y frontend de PS y apagar Dev si lo pide).

### Icono de pantalla de inicio en iPhone (PS)

- Publicado el 2026-12-16 con autorización del usuario en `78b421a`. El icono tenía fondo transparente y iOS lo pintaba de negro. Se agregó `frontend/public/apple-touch-icon.png` (180x180, fondo blanco, sin transparencia) y `index.html` lo enlaza con `?v=20261216`; si cambia el dibujo, subir ese número porque Cloudflare y Safari guardan la imagen un año. `favicon.png` no cambió.
- HEAD, GitHub `origin/main` y los frontends de Dev y PS quedaron en `78b421a` (estampa encontrada en los archivos publicados; no se abrió Configuración con sesión). Solo se recreó el frontend de PS; backend, programador, Postgres y Redis conservaron sus contenedores, sin migraciones. PS web 200 y API 401 sin sesión. Dev apagado con sus volúmenes.
- Respaldo del frontend anterior: `/Users/homeserver/backups/personal-shopper-prod/icono-20261216T170513Z/` con copia verificada en HDD_ORANGE4TB e imagen `personal-shopper-frontend:before-icono-c96b8c2`.
- Confirmado por el usuario en su iPhone el 2026-12-16: se ve blanco. Sin pendientes.

### Leyenda de avisos automáticos de bodega (PS)

- Publicado el 2026-12-15 en `c96b8c2`. El título «Avisos automáticos de bodega» muestra debajo «Clientes con productos de más de 30 días» con texto secundario. Se verificaron la leyenda y la estampa en Configuración de Dev y PS con Chromium y API simulada. HEAD y GitHub coinciden con ambos frontends.
- Se reconstruyó únicamente el frontend de PS. Backend, programador, Postgres y Redis conservaron sus contenedores. PS dio HTTP 200 después de apagar Dev y se verificó que los avisos siguen activos viernes a las 21:00. Dev quedó apagado sin programador y con sus volúmenes. Promoción completa.

### Zona de los avisos de bodega (PS)

- Se retiró la leyenda de Matamoros del bloque de avisos. El programador y su vista previa consultan la zona que el usuario eligió en Configuración del sistema.
- Publicado el 2026-12-15 con autorización. Commit `8cfb63a` verificado en HEAD, GitHub, PS y la imagen de Dev. Pasaron 17 pruebas antes de publicar. PS mostró la versión en Configuración con Chromium y API simulada. El programador real quedó activo los viernes a las 21:00 según la zona seleccionada (Matamoros al verificar); se comprobó el cálculo de la ventana sin enviar mensajes de prueba.
- Se reconstruyeron frontend, backend y programador de PS. Se conservaron los contenedores de Postgres y Redis y no se aplicaron migraciones. PS y NPM respondieron 200. Dev sigue apagado y sin programador. Promoción completa.

### Horario editable para avisos de bodega (PS)

- El interruptor sigue en Configuración del sistema. En PS los administradores pueden guardar día y hora del envío semanal, incluso con el interruptor apagado. Por defecto viernes 21:00 hora de Matamoros, conservando la ventana existente de cinco minutos. Guardar el horario no enciende el programador.
- El servicio lee el horario en cada comprobación sin reiniciarse. Dev sigue sin programador. El ajuste se guarda en la configuración del sistema, sin migración ni cambios al registro de avisos enviados.

- Publicado el 2026-12-15 con autorización. HEAD, GitHub `origin/main`, PS y Dev en `f35eceb`. Configuración mostró el mismo commit en ambos entornos en Chromium con API simulada. Las 16 pruebas Django pasaron en Dev. Se publicaron frontend, backend y programador de PS. El backend y el programador leen avisos activos los viernes a las 21:00 de Matamoros. Sin migraciones, sin envíos de prueba y sin reiniciar Postgres ni Redis de PS. PS respondió HTTP 200 después del despliegue.
- Dev apagado después de verificar la versión, con sus cuatro contenedores detenidos y sus volúmenes conservados. Dev sigue sin programador. No queda promoción pendiente.

### Cierre operativo (2026-12-15) — avisos semanales de bodega

- Publicado y verificado el commit `d6bdc83` en local/GitHub/PS/Dev. Activo únicamente en PS, con el perfil de Paola en la sesión WAHA que comparten las cuentas configuradas. Viernes 21:00 de Matamoros, 32 días como mínimo y un solo aviso registrado por cliente.
- Se aplicó 0056 y se marcaron en PS las siete clientas del corte aprobado. La comprobación para el 18-dic dio una sola pendiente con cuatro productos y 36 días máximos proyectados. No se enviaron mensajes durante el despliegue. Dev queda encendido para pruebas sin contenedor programador y rechaza encenderlo.
- Ajuste **Settings → Avisos automáticos de bodega**, disponible para administradores de PS. Se verificó apagar/encender en la API real, lectura del estado encendido desde el contenedor programador y control visible en Chromium. El estado se guarda en el archivo de configuración compartido con el backend; el programador lo consulta antes de cada envío.
- 77 pruebas Django y 28 Node pasaron. Assets de frontend y archivos Python verificados idénticos en PS/Dev, web de ambos 200. Respaldo previo a 0056 y evidencias en `/Users/homeserver/backups/personal-shopper-prod/warehouse-reminders-20261215T221408Z/` con copia verificada en HDD_ORANGE4TB. Se conservaron los contenedores de Postgres y Redis. No queda otro paso pendiente antes del primer envío.

### Recordatorios semanales de bodega (2026-12-15, en Dev)

- Clientes → Más de 30 días. El botón de recordatorio usa un estado persistente por cliente compartido entre envío manual y programación. Palomita para confirmación o aviso previo registrado. Si WAHA devuelve un error ambiguo, queda para revisión y se evita el reintento automático. El límite de envío programado es 32 días para productos pendientes y aún sin asignar a un envío.
- Opción de servicio Docker `warehouse-reminders` (perfil optativo, no se inicia normalmente). Ejecuta los viernes a las 21:00 de America/Matamoros, con ventana de arranque de cinco minutos. Requiere un usuario WAHA válido y registrar primero los avisos previos. Comando `warehouse_reminders` sin argumentos lista los pendientes sin enviar; `--mark-sent ID...` registra avisos hechos anteriormente. Aplicar migración 0056 y publicar/activar en PS solo tras validación de Dev y autorización de promoción.
- Corte confirmado con el usuario: Esmeralda 4434 inclusive y clientas anteriores por mayor antigüedad, más las dos clientas indicadas. Tras excluirlas y omitir inventario sin teléfono, la revisión de PS del 15-dic dejó una sola clienta pendiente. Preparar el registro inicial antes de activar el servicio en PS. No se copiaron datos de PS a Dev.

- Cierre de Dev: HEAD y frontend Dev `b95b9d3`, 0056 aplicada en Dev y siete avisos previos marcados en su base. 75 pruebas Django y 28 Node pasaron, incluido WAHA simulado, envío repetido y manejo conservador de error ambiguo. Dev sigue encendido; el programador está apagado. PS y GitHub siguen en su versión anterior (main `ce378aa`, frontend PS `5fca09b`). La base de Dev es una copia anterior y su lista de prueba no refleja la lista real de PS.
- Para publicar, elegir la cuenta WAHA emisora entre las ya configuradas. Aplicar 0056 tras el respaldo, verificar de nuevo la cohorte inicial de siete, registrarla con `warehouse_reminders --mark-sent` y comparar el listado de pendientes con el corte aprobado. Configurar `WAREHOUSE_REMINDER_WAHA_USER_ID` y `WAREHOUSE_REMINDER_INITIAL_CLIENT_IDS` antes de levantar exclusivamente el servicio optativo. La proyección de hoy para el viernes 18/12 arrojó una sola pendiente con teléfono (4 productos, 33 días hoy).

- El usuario autorizó publicar y activar el recordatorio exclusivamente en PS y registrar primero los avisos previos. Las tres cuentas WAHA configuradas apuntan a la misma sesión. Se usará el perfil de Paola. Dev permanece como entorno de pruebas con el servicio programado ausente.

- Configuración del sistema incorpora el interruptor de Avisos automáticos de bodega. Solo administradores de PS lo pueden encender. El servicio lee el ajuste compartido antes de iniciar y entre avisos. Apagarlo conserva los registros y pausa envíos nuevos. Dev muestra el interruptor apagado y bloqueado, y no instala el programador.

### Revisión de continuidad (2026-12-15)

- Fuentes: índice de conversaciones y artefactos locales de Antigravity para ubicación/Docker, cierres del proyecto conservados en Claude y MemPalace, Git y estado real de Docker. Algunas notas antiguas apuntan a Documents; ambos proyectos Docker usan el checkout de `/Users/homeserver/docker/personal-shopper`.
- Local y GitHub main coinciden en `ce378aa`. El backend de PS tiene el ajuste del 14-dic; `settings.py` coincide con HEAD, `CONN_MAX_AGE=0`, health checks activos y dos límites de inactividad de Postgres de 5 minutos. PS respondió 200 en web y 401 en API sin sesión, como corresponde. Había una conexión cliente a la base durante la comprobación. Frontend de PS estampado en `5fca09b`; el diff hasta `ce378aa` no contiene cambios de frontend.
- Dev está detenido en sus cuatro servicios; su último frontend grabado está en `69c7f6f`. No hay paridad de estampas en ejecución. Para el siguiente cambio, arrancar y reconstruir Dev desde el commit de trabajo con el script existente.
- La palomita de WhatsApp del 30-nov está incluida en producción según el cierre del 8-dic y la ascendencia de Git. Ya se publicaron mejoras de sesión y acceso, enlaces sin costos de compra con «Por enviar» y visor, miniaturas, zona horaria de reportes, actualizaciones parciales y optimización de listas.
- El log nocturno del 15-dic registra respaldo PostgreSQL de PS y copia incremental de fotos en HDD_ORANGE4TB. Las optimizaciones avanzadas del plan del 9-dic y el uso de un pool de conexiones si crece la concurrencia son propuestas. Se mantiene la decisión de conservar las fechas históricas. No se identificó un cambio aprobado pendiente de publicar en las fuentes revisadas.
- Esta revisión fue de lectura en los entornos. Las notas de continuidad se guardaron localmente sin crear release.

### Login caído por conexiones a Postgres (2026-12-14) — corregido en PS y Dev

- PS rechazaba todo (login 500) con `FATAL: sorry, too many clients already`: 100 conexiones `idle` del backend. Bajo Daphne/ASGI las conexiones persistentes (`DB_CONN_MAX_AGE=5`) quedan en hilos del pool y nunca se cierran.
- Corrección: `DB_CONN_MAX_AGE=0` (por defecto en `settings.py`, `docker-compose.yml`, `.env` y `dev.env`) + `CONN_HEALTH_CHECKS`, y en Postgres `idle_session_timeout=5min` e `idle_in_transaction_session_timeout=5min` como red de seguridad. No volver a subir `DB_CONN_MAX_AGE` mientras se use Daphne.
- Se aplicó primero de emergencia en PS (backend construido sin commit) y después se alineó PS y Dev en el mismo commit. Prueba: 1500 peticiones / 60 en paralelo, todas 200, pico 46 conexiones y vuelve a 1. Detalle: `docs/incident-20261214-login-too-many-clients.md`.

### Ajustes posteriores (2026-12-09 tarde) — publicados en PS

- Publicado en PS con autorización del usuario: release `5fca09b`, también en GitHub main. Respaldo `/Users/homeserver/backups/personal-shopper-prod/release-20261209T185240Z/` con copia idéntica en HDD_ORANGE4TB; imágenes previas `before-release-896fc77`. Conteos y 18 consultas de la API idénticos antes/después. Backend con límite de 1.5 GiB (~310 MB al arrancar), sin errores. Enlace verificado en móvil: «Están en bodega.», «21 Productos».
- Dev apagado a petición del usuario (contenedores detenidos con `docker stop`, sin borrar volúmenes; política `unless-stopped`, así que no arrancan solos). Para usarlo otra vez: `./scripts/dev-up.sh`.
- Revisión automática del respaldo nocturno de fotos programada para el 2026-12-10 a las 9:00 (tarea `ps-revisar-respaldo-fotos`, solo lectura).
- Cambios incluidos (commits `8f4c5e7`..`5fca09b`): el visor oculta los globos (contador, precio, nombre y fecha) y muestra un círculo de carga hasta que aparece la foto; la X siempre se ve. «Por enviar» dice solo «Están en bodega.». En el envío del enlace dice «N Productos» a la izquierda (sin «items»), con una tarjeta por fila en teléfonos angostos (<420 px) para que los precios no se corten.
- Prueba de carga en Dev (`load4.mjs` en el scratchpad): 4 usuarias durante 20 min, unas 4 veces el ritmo real. Hubo 4,722 solicitudes, 133 pagos de prueba creados y borrados (todos 204, sin sobrantes), WebSocket estable (2,126 avisos, 1 reconexión). Todos los errores fueron archivos «._» de macOS que la app nunca pide. Memoria: pico de 796 MB cuando las 4 abrieron la app a la vez (listas completas); después estable en ~550 MB, sin crecer. CPU promedio 12 %. Por eso `mem_limit` subió de 1g a `1536m` (la VM de Docker tiene 8.2 GB; los contenedores usan ~6 GB). PS seguía con 1 GiB y usaba ~610–650 MB con uso real.

### Bloque de velocidad y enlace de clientas (2026-12-09) — publicado en PS

- Publicado en PS el 2026-12-09 (~11:45 Matamoros) con autorización del usuario: release `896fc77`, también en GitHub main. Respaldo `/Users/homeserver/backups/personal-shopper-prod/release-20261209T174031Z/` (dump, .env, conteos) con copia idéntica en `/Volumes/HDD_ORANGE4TB/Backup_Docker_DB/files/personal-shopper-releases/prod/`; imágenes previas `personal-shopper-{backend,frontend}:before-release-2a6f342`. Solo se recrearon backend y frontend; sin migraciones. Conteos y 18 consultas de la API idénticos antes/después. Backend con límite de 1 GiB (~350 MB en uso). Miniaturas de PS generadas con `nice -n 15 make_thumbnails`. Verificado en navegador: envíos con miniaturas, sin recargas completas repetidas, enlace de clienta con «Por enviar» y visor con flechas.

- Decisión del usuario: no subir nada a producción hasta terminar todo el bloque. PS sigue en `2a6f342`; Dev tiene todo lo siguiente.
- Fase 1: los avisos en tiempo real incluyen `client_ids`/`shopping_ids` (`realtime_scope` en `views.py`) y las listas aceptan `?ids=`; la app refresca solo lo afectado (`scopedRefresh.js`). Causa raíz encontrada: el chequeo cada 12 s recargaba `clients/` y `shoppings/` completos en cada dispositivo; ahora solo si la conexión está caída o cada 15 min. Los pagos ya avisan a los demás dispositivos. Verificado en Dev con un pago de prueba creado y borrado: saldo correcto y pantalla idéntica a una recarga completa.
- Fase 2: listas más rápidas con el mismo contenido (huella idéntica): clientas 1.58→0.87 s (151→7 consultas), shoppings 1.29→0.35 s (297→5).
- Fase 3: miniaturas WebP 640 px en `/media/thumbs/<ruta>.webp` (`api/thumbnails.py`), creadas al primer uso o con `python manage.py make_thumbnails` (Dev: 3,678 en 5.5 min, ~29 KB cada una, sin errores); tarjetas, galerías y enlace de clientas las usan con respaldo a la original. Originales intactos. En PS conviene correr `make_thumbnails` con `nice` tras desplegar.
- Pedidos del usuario: «Actualizando» discreto junto al botón de refrescar; enlace de clienta con visor de flechas (nombre, día del shopping, precio que paga), rediseño (Plus Jakarta Sans solo en el enlace, sin etiquetas en mayúsculas, botón «Todos mis envíos») y sección «Por enviar» («Están en bodega. Aún no van en un envío.»).
- Memoria: con los cambios el backend de Dev usa ~250–370 MB (antes ~570); intercambio 2.3/3 GB. No se agregaron procesos; `mem_limit: ${BACKEND_MEM_LIMIT:-1g}` en `docker-compose.yml` probado en Dev sin reinicios.
- Pruebas: 68 Django y 49 Node en verde; sin migraciones.

### Dónde viven los respaldos (2026-12-09)

- Discos: `/Volumes/Seagate20TB` (externo, fotos originales de PS y Dev) y `/Volumes/HDD_ORANGE4TB` (externo, otro disco físico, respaldos). El disco interno de la Mac no debe ser el único lugar de ningún respaldo.
- Base de PS: diaria 3:45 en `/Volumes/HDD_ORANGE4TB/Backup_Docker_DB/postgres/personal-shopper/` (18 días). Fotos de PS: `/Volumes/HDD_ORANGE4TB/Backup_Docker_DB/files/personal-shopper-media/ps/`.
- Respaldos de despliegues y de Dev: se crean en `/Users/homeserver/backups/personal-shopper-{prod,dev}/` y además se copian a `/Volumes/HDD_ORANGE4TB/Backup_Docker_DB/files/personal-shopper-releases/{prod,dev}/` (permisos 700; contienen `.env`). Regla: en cada despliegue copiar el respaldo nuevo a esa carpeta externa y verificarlo.

### Diagnóstico de velocidad (2026-12-09) — plan propuesto, sin implementar

- Medido en PS (solo lecturas): tiempo de servidor `clients/` 3.9 s (4.5 MB), `shoppings/` 4.1 s (3.4 MB), `payments/` 0.95 s, `receipts/` 9.6 s (~8,300 consultas, 33 MB) y `products/` 2.0 s (~500 consultas, 41 MB); la app no pide nunca las listas completas de `receipts/` ni `products/`. Cloudflare ya comprime (br).
- Causa principal: `refreshCoreData` recarga `clients/` + `shoppings/` completos tras cada aviso en tiempo real y tras guardar un pago; el 8-dic hubo 1,352 recargas de cada una (pico 285/h a las 13 h) en un único proceso daphne (1 de 10 núcleos). Abrir la app en Dev: ~5.5 s esperando esas dos listas. Cambiar de menú ya es rápido (datos en memoria).
- Fotos: productos mediana 270 KB, p90 1.7 MB (900×1600) para tarjetas de ~130 px; tickets ~2.6 MB; sin miniaturas. Cloudflare las guarda 4 h.
- Plan por fases (Dev primero, medir antes/después, PS con autorización): 1) actualizar solo la clienta/shopping afectados al guardar y juntar avisos en tiempo real; indicador global «Actualizando…»; varios procesos del servidor. 2) listas resumidas de clientas y shoppings con consultas optimizadas; arreglar o cerrar listas de tickets/productos. 3) miniaturas para tarjetas y galerías (archivos nuevos, originales intactos) y fotos servidas por nginx con caché larga. 4) contenedores sin root, alertas de caída/respaldo, dividir `App.jsx` por partes con pruebas.

### Reportes por día del sistema y respaldo de fotos (2026-12-09)

- Reportes: el rango por defecto (1.º del mes a hoy) y el día de cada envío/shopping/gasto usaban `toISOString()` (UTC); lo creado después de las 18:00 en Matamoros contaba como día siguiente y podía quedar fuera del rango (al usuario ya le pasó). Ahora usan el horario del sistema (`getAppDate`). Prueba nueva en `reportWorkbook.test.mjs`; 35 Node en verde con el dispositivo en Matamoros, UTC y Tokio.
- Fotos: confirmado que las 3,765 rutas de la base de PS existen en `/Volumes/Seagate20TB/personal_shopper_media/ps` (Dev: 3,337 en `.../dev`), sin volúmenes Docker sobrantes. El respaldo nocturno (`/Users/homeserver/docker/backups/scripts/backup-databases.sh`, 3:45) ahora copia también esas fotos con `rsync -a` incremental y sin borrar a `/Volumes/HDD_ORANGE4TB/Backup_Docker_DB/files/personal-shopper-media/ps` (copia inicial verificada: 4,752 archivos, mismos nombres y tamaños). Copia del script anterior: `/Users/homeserver/backups/backup-databases.sh.before-ps-media-20261209`.
- Decisiones: las `purchase_date` viejas se quedan como están; el interruptor del catálogo se queda como está.

### Horario del sistema en Settings (2026-12-09)

- Pedido del usuario: el horario se elige en Settings, con America/Matamoros por defecto, en un combo con las zonas que aplican. Se guarda en `system_settings.json` junto a la media (mismo patrón que el estado del catálogo; sin tabla ni migración) vía `backend/api/system_settings.py`; `GET/PATCH /api/settings/system/` (leer con sesión; cambiar solo administrador BOTH; solo zonas de la lista).
- Lo usan: fecha de pago automática de la primera evidencia (backend), `purchase_date` de productos nuevos, fechas de tarjeta y visor, días de envío pendiente en Clientes, gastos y la fecha de creación del envío (`frontend/src/appTimeZone.js`). El combo muestra el desfase de hoy (Matamoros UTC-6 en invierno, UTC-5 en verano).
- Pruebas: `test_system_time_zone.py` (5) y `appTimeZone.test.mjs` (4); 58 Django y 34 Node en verde (app probada con el dispositivo en Matamoros y en Tokio).

### Release en PS 3434657 (2026-12-09 ~00:28 CST)

- Autorizado por el usuario. PS y GitHub `main` en `3434657` (evidencia con sesión actual, Django 5.2.20, visor de fotos, enlaces sin costos ni precio de compra, sesión que se renueva sola, fechas en America/Matamoros). Solo backend y frontend recreados; Postgres y Redis intactos; sin migraciones.
- Verificado: conteos de las 31 tablas y 4,750 archivos idénticos; 18/18 consultas de la API idénticas; anónimo 401; catálogo 200; WS anónimo 403 y con sesión 101; 86 enlaces de clienta revisados sin costos internos (armando el contenido en shell, sin abrir la vista pública para no tocar `last_accessed_at`); en navegador la sesión vencida se renovó sola (una renovación) y el visor muestra la fecha del shopping.
- Respaldo y reversión: `/Users/homeserver/backups/personal-shopper-prod/release-20261209T062729Z/`; imágenes `personal-shopper-{backend,frontend}:before-release-0d6663a`.
- Pendiente de autorización: `4b6c1aa` (el socket viejo de avisos seguía reintentando cada 5 s tras renovar; solo frontend). Dev ya lo tiene.

### Enlaces de clienta sin costos y sesión que se renueva sola (2026-12-08)

- Decisiones del usuario: los enlaces de clienta NO caducan (se quedan así); las fotos siguen abriendo por dirección (sin sesión) porque las clientas las ven en sus enlaces; la contraseña de Postgres se queda (no tiene puertos publicados).
- Enlaces públicos (`client-share`, `shipment-share`, respuesta de `build-shipment`): `public_*_payload` en `views.py` quita costo de guía, costo de seguro, `created_by`, quién pagó y totales de ticket; el precio de compra (tienda) nunca viaja; si un producto no tuviera precio de venta la página no muestra precio (en PS hoy son 0 de 2,617), y el total del enlace suma solo precios de venta. También se filtra el resumen de envío dentro de cada producto. La página pública no usaba ninguno de esos campos: en Dev dos enlaces reales dieron el mismo texto (hash), montos y 13 fotos antes/después. Nota: sin `client_price` la página muestra «GRATIS», nunca el costo de guía.
- Sesión: el login guarda el pase de renovación; cuando el acceso de 7 días vence, `useApiClient` lo renueva una sola vez para todas las peticiones, reintenta (incluidas subidas) y solo manda al login si el pase también venció. `ROTATE_REFRESH_TOKENS` entrega un pase nuevo de 30 días en cada renovación. Quien inició sesión antes de este cambio entra una vez más al vencer su acceso. Pruebas: `useApiClient.test.mjs` (7) y `test_session_renewal.py` (3).
- Avisos en tiempo real tras renovar (2026-12-09): al cambiar la sesión, el socket viejo seguía reintentando cada 5 s con la sesión vencida (visto en PS tras el despliegue, solo en la ventana de prueba). Arreglo en `useRealtimeUpdates.js`: cada ejecución del efecto marca su conexión como detenida al limpiarse. Prueba `useRealtimeUpdates.test.mjs`.
- Visor: fecha de compra arriba al centro, precio de venta solo como monto arriba a la derecha, nombre abajo en una línea.
- Visor (ajuste 2026-12-09): flechas a los lados de la pantalla, fuera de la foto; sin «Abrir enlace» ni la leyenda «Toca la imagen para copiarla»; la X de cerrar va dentro de la foto junto al precio y Esc también cierra. Tocar la imagen sigue copiándola. La fecha de compra va en la burbuja de abajo, a la derecha del nombre y del mismo tamaño.
- Fecha del visor vs tarjeta (2026-12-09): la tarjeta muestra el día del shopping y el visor usaba `purchase_date`, que la app guardaba con `toISOString()` (UTC): todo producto capturado después de las 18:00 de México quedaba con el día siguiente (en Dev 136 de 2,305; envío 163: 8 productos del 5-nov guardados como 6-nov). Arreglo: todo el sistema corre en America/Matamoros (indicación del usuario). La fecha correcta es la del día del shopping: tarjeta y visor usan `formatShipmentProductDate` (shopping en el calendario de Matamoros, sin importar la zona del dispositivo) y los productos nuevos guardan `getMatamorosDate()` como `purchase_date`. Pruebas en verde con el dispositivo en Matamoros, UTC y Tokio. Nota: `DJANGO_TIME_ZONE` del backend sigue en UTC en PS y Dev (las fechas se guardan en UTC y se muestran en Matamoros); no se cambió. Los registros ya guardados NO se corrigieron (cambio de datos pendiente de decisión del usuario).

### Visor de fotos en Envíos y Django 5.2 (2026-12-08)

- Pedido del usuario: al abrir en grande la foto de un producto de un envío, flechas a los lados para pasar solo entre las fotos de ese envío, y abajo, discreto pero visible, fecha de compra y precio de venta. `shipmentGallery.js` arma la galería (fecha `purchase_date`, si falta la del shopping; venta con `getProductPaymentAmount`, el mismo monto de la tarjeta). `FullscreenImageModal` muestra flechas, contador, teclado ←/→ y deslizar en celular solo si la imagen trae galería; las demás imágenes no cambian. Copiar y «Abrir enlace» siguen a la foto actual.
- Django 5.1.6 → 5.2.20 LTS (DRF 3.16.1, simplejwt 5.5.1, cors-headers 4.7.0). Sin migraciones; 46 pruebas Django en verde; en Dev 18/18 consultas de la API idénticas antes/después, login, enlaces públicos, fotos y WebSocket OK. Imagen previa: `personal-shopper-dev-backend:before-django52-caee924`.

### Evidencia de envíos y sesión vencida (2026-12-08)

- Síntoma reportado por el usuario (celular): al subir evidencia aparecía un error de sesión y tenía que cerrar todo y volver a entrar. En el proxy hay 401 en `upload-evidence` desde el 2026-11-04 (iPhone y Firefox), con la sesión ya renovada y el resto de la API respondiendo 200.
- Causa: `openShipmentEvidencePicker` y `openShipmentEvidenceReplacePicker` (`useShipmentsDomain.js`) se memorizaban solo con `openImageSourcePicker`, así que conservaban la función de subida del primer render y con ella la sesión con la que cargó la pantalla. Tras volver a iniciar sesión, la subida mandaba la sesión vencida; el 401 `token_not_valid` además cerraba la sesión.
- Arreglo: ambos callbacks dependen ahora de la función de subida/reemplazo actual. Prueba nueva `useShipmentsDomain.evidence.test.mjs` (falla antes, pasa después); 16 pruebas Node en verde. Sin cambios de backend ni datos.

### Refuerzo de seguridad (2026-12-08)

- Auditoría y correcciones hechas por Claude a petición del usuario, sin cambios en cálculos, flujos de negocio, modelos ni migraciones (`makemigrations --check` limpio).
- Acceso: toda la API exige sesión salvo las vistas públicas que lo declaran (enlaces de clienta, catálogo público, login). Productos, tickets y escaneo de ticket quedaron detrás de sesión. Crear usuarios requiere un administrador (rol BOTH) con sesión; los roles se validan y un usuario sin ese rol no puede cambiar el suyo. El listado de usuarios ya no entrega la configuración de WhatsApp de otros; el perfil propio sí la conserva. Solo un administrador cambia la URL de WAHA.
- Configuración: `DJANGO_SECRET_KEY` es obligatoria, privada y de 32+ caracteres; los scripts `dev-up.sh` y `ps-up.sh` se detienen sin cambiar nada si falta en el archivo de entorno. `DJANGO_DEBUG` y CORS abierto quedan apagados por defecto. Las fotos y evidencias conservan sus mismas direcciones, ahora servidas por una ruta propia que no depende de DEBUG. `.env` y `dev.env` se ignoran en Git.
- Límites: intentos de login y pedidos del catálogo público tienen tope por conexión (`backend/api/throttling.py`), con margen amplio para una oficina que comparte IP.
- Tiempo real: el WebSocket de avisos solo acepta conexiones con sesión.
- nginx: cabeceras `nosniff`, `X-Frame-Options`, `Referrer-Policy` y una política que impide ejecutar como página un archivo subido.
- Pruebas: `backend/api/tests/test_access_control.py` (27 nuevas). Total 46 Django y 14 Node en verde contra un Postgres desechable y aislado; no se usaron las bases de Dev ni PS.
- Lección operativa: para un Postgres de pruebas desechable crear la red de Docker con subred explícita (por ejemplo `172.16.199.0/24`). El 2026-12-08 una red creada sin subred tomó `192.168.0.0/20`, chocó con la LAN `192.168.3.x` que usa el proxy y dejó sin respuesta los sitios públicos unos 11 minutos (14:18–14:28) hasta eliminarla.
- Al desplegar se cierra una vez la sesión de los usuarios por el cambio de clave; los enlaces compartidos siguen funcionando.
- Desplegado en PS el 2026-12-08 (~23:23 CST) con autorización del usuario, junto con la marca de WhatsApp enviada (`9dee7b6`). Local, GitHub `main`, Dev y PS en `0d6663a`. Se agregó al `.env` de PS una clave privada nueva, `DJANGO_DEBUG=false` y `CORS_ALLOW_ALL_ORIGINS=false`; solo se recrearon backend y frontend (Postgres y Redis intactos), sin migraciones.
- Verificado en PS: conteos de filas de todas las tablas y 4,750 archivos de media idénticos antes/después; 17 de 18 consultas de la API byte a byte iguales (usuarios solo perdió los 3 campos de WAHA); sin sesión 401 en productos, tickets, clientas, usuarios y registro; catálogo público, un enlace de clienta y sus fotos 200; WebSocket anónimo 403; sin CORS ajeno; inicio, envíos (143) y clientas (112) sin errores en navegador.
- Respaldo y reversión: `/Users/homeserver/backups/personal-shopper-prod/security-20261209T052239Z/` (dump, `.env` previo, conteos, `release.json`); imágenes `personal-shopper-{backend,frontend}:before-security-ff2fcec`.
- Pendientes que requieren decisión del usuario (no hechos): contraseña de Postgres, caducidad de enlaces de clienta y token guardado en claro, costos de compra en respuestas públicas, media accesible por URL sin sesión, duración de sesión (7/30 días), actualización de Django 5.1, contenedores como root, puertos 18173/18174 en la LAN. Detalle en MemPalace (`docker/personal_shopper`, 2026-12-08).

### Marca de WhatsApp en Envíos (2026-11-30)

- Tras confirmación positiva de WAHA, el botón del envío muestra una palomita y la etiqueta «WhatsApp enviado · Volver a enviar». Se conserva el borrador al volver a pulsarlo. Cancelación, error y falta de confirmación no marcan el envío. El recordatorio de bodega no escribe esta marca.
- La marca se guarda por ID de envío en el almacenamiento local del navegador. Permanece al recargar y se comparte entre pestañas del mismo sitio en ese navegador. No representa confirmación de lectura o entrega y no se replica a otros dispositivos. Sin migraciones. Ajuste para revisar en Dev.

- Cierre en Dev: HEAD y frontend Dev en `9dee7b6`, PS y origin/main en `ff2fcec`. Build y Chromium con WAHA interceptado verificaron cancelar, error HTTP, respuesta sin confirmación, éxito, recarga y reapertura del borrador. Revisión visual móvil/escritorio. Dev sigue activo para revisión. La escritura en MemPalace quedó pendiente porque otro proceso de indexación mantiene ocupado el palacio.

### Último cierre operativo verificado: 2026-11-24

- Ajuste visual de Comentario interno publicado en `ff2fcec`. Local, GitHub main, frontend Dev y PS verificados en el mismo commit con assets idénticos. En Chromium el texto escrito pasó de 1.0:1 a 18.4:1 en noche y tiene 17.8:1 de día. El título y el placeholder también se comprobaron en ambos temas. Web y API PS 200.
- Se reconstruyeron solo frontends. Backend, PostgreSQL y Redis de PS conservaron IDs y arranque. Dev continúa encendido. Cierre registrado en MemPalace.

### Cierre anterior: despliegue del comentario y WhatsApp (2026-11-24)

- Release `5507139` activo en PS y Dev. HEAD, GitHub `main` y estampas de ambos frontends coinciden; se compararon todos los assets y archivos Python instalados. Dev permanece encendido.
- El usuario autorizó el despliegue y la columna de comentario interno con la condición de conservar los registros y funciones existentes. PostgreSQL y Redis conservaron contenedores y montajes; solo se reconstruyeron frontend y backend de PS. Se aplicó exclusivamente la migración 0055. No se importaron datos de Dev ni se enviaron mensajes.
- Pasaron 19 pruebas Django y 9 Node; migraciones al día, validación de serializadores, web y API de PS 200. Respaldo verificado y referencias de recuperación en `/Users/homeserver/backups/personal-shopper-prod/shipment-comment-20261125T044131Z/`.
- El cierre está en MemPalace. Este archivo queda actualizado localmente sin crear un commit posterior al despliegue.

### Contraste del comentario interno (2026-11-24)

- El textarea de Comentario interno tenía contraste de 1.0:1 en modo noche. Se aplican colores explícitos de título, fondo, texto y placeholder según el tema en tarjeta y modal. Ajuste de frontend autorizado por el usuario para Dev/GitHub/PS, con validación de ambos modos y paridad.

### Cambios revisados en Dev y publicados en PS (2026-11-24)

- En Envíos, comentario interno opcional por envío, compartido entre sus cajas, editable al crear o guardar cambios. Columna Comentario interno en ENVIOS del reporte general (Excel y CSV). El campo solo se incluye en la API autenticada de Envíos; el enlace del cliente, el del envío y los mensajes no contienen la nota. La migración Dev 0055 agrega el campo.
- El botón de WhatsApp de Envíos abre un editor con saludo, enlace enfocado en ese envío y formato WhatsApp. Clientes con productos sin asignar a un envío de más de 30 días tienen un botón individual para un recordatorio editable con número de productos, días en bodega e historial. Enviar usa el texto editado tras confirmarlo. Las pruebas interceptan WAHA y no envían mensajes reales.
- En la tarjeta expandida de Envíos, Guardar cambios se mueve junto a Items como botón de disquete. Conserva la acción de guardado y su indicador de progreso. Restablecer permanece abajo.
- Ajuste de revisión: disquete cuadrado con esquinas redondeadas junto a Items, con el mismo tamaño que las acciones superiores (40 px en escritorio y 34 px en móvil). Comentario interno plegable antes de Paquetería y Guía en las dos presentaciones del formulario. En el reporte Excel/CSV, columna Comentario interno al lado de Guía en la fila del envío, repetido en ambas filas si el envío tiene dos cajas.
- Ambos borradores de WhatsApp tienen una barra de formato nativo de WhatsApp: negrita, cursiva, tachado, monoespaciado, viñetas, números y cita. Al escribir, el editor usa un borde discreto sin el halo del cuadro genérico.
- La barra de formato compartida por los dos editores de WhatsApp usa iconos claros en modo noche para que contrasten con la barra oscura.
- Recordatorio de resguardo: justo después del saludo, se aclara que, según las políticas del negocio, el plazo es de 30 días y después el equipo ya no se hace responsable de los productos, que podrían descartarse. Le siguen conteo, antigüedad, invitación a agendar e historial.
- Si algún producto pendiente supera 45 días, el recordatorio selecciona el aviso extendido y cuenta solo los productos de ese grupo. Usa nombre, cantidad y antigüedad con negritas de WhatsApp, política de 30 días al principio y enlace al historial. El aviso de 30 a 45 días usa la redacción aportada por el usuario, con nombre, cantidad y antigüedad reales, énfasis WhatsApp y enlace al historial. El filtro existente empieza al superar 30 días; el día 45 usa este aviso. El texto usa «productos» también en el párrafo de la política, y «Cada client@» a petición del usuario.
- El 2026-11-24 el usuario pidió commit y despliegue en PS, y luego indicó no tocar bases de datos ni lógicas existentes. La versión completa queda guardada en GitHub en `dev/shipments-whatsapp-2026-11-24` en `120b2d1`, igual que HEAD y frontend Dev. PS y `origin/main` siguen en `94035f6`. El usuario confirmó la promoción con la condición de conservar los registros y las funciones existentes. Aplicar únicamente 0055 para agregar el comentario interno con valor inicial vacío, con respaldo verificado y sin restaurar ni copiar datos desde Dev.

- Cierre del 2026-11-24: Dev en `341674f`, cuatro servicios encendidos para revisión, migración 0055 aplicada. PS y origin/main en `94035f6`. Pasaron 19 pruebas Django y 9 pruebas Node, compilación y verificación de migraciones. Playwright verificó guardar la nota desde Envíos, abrir el borrador con enlace enfocado, cancelar sin envío y usar el texto editado del recordatorio con 2 productos de 35–42 días. Capturas revisadas en escritorio/móvil; WAHA interceptado y datos de prueba retirados. Pendiente: revisión del usuario en Dev y autorización separada si se promueve a PS.

- Seguimiento del 2026-11-24: frontend de Dev en `a945378`, backend de Dev conserva `341674f` con migración 0055. Compilación y revisión en Chromium móvil/escritorio: un solo botón de disquete junto a Items, inicia el guardado verificado con solicitud interceptada. Dev encendido. Local HEAD `a945378`; PS y origin/main en `94035f6`. Pendiente revisión del usuario.

- Revisión visual final del 2026-11-24: local y frontend Dev en `cae5972`. Chromium confirmó disquete cuadrado de 32 px con radio de 8 px y comentario plegable antes de Paquetería y Guía en escritorio y móvil. Pasaron 4 pruebas de reporte y compilación. Dev encendido para revisión; PS/origin/main en `94035f6`.

- Cierre del ajuste de edición y tamaño (2026-11-24): HEAD y frontend Dev `0b6c3da`, backend Dev de `341674f`, PS/origin/main `94035f6`. Compilación y Chromium verificaron los siete formatos, ausencia de halo, cancelación sin envío y coincidencia del tamaño/radio de Guardar con las acciones superiores a 390 y 1440 px. Dev queda encendido, pendiente revisión.

- Cierre de contraste nocturno (2026-11-24): HEAD y frontend Dev `ca04a10`. Compilación y Chromium confirman contraste en los siete controles de formato (1.2:1 antes y 13.3:1 ahora en noche; día sigue en 16.7:1). Ambos borradores comparten el componente. Dev activo, backend Dev de `341674f`, PS/origin/main `94035f6`. Pendiente revisión en Dev.

- Cierre del ajuste de resguardo (2026-11-24): frontend Dev y HEAD `b8c0a8d`, backend Dev de `341674f`, PS/origin/main `94035f6`. Compilación y verificación del orden del borrador para uno y varios productos. Dev encendido para revisión.

- Cierre del borrador de más de 45 días (2026-11-24): frontend Dev y HEAD `72bf230`, backend Dev de `341674f`, PS/origin/main `94035f6`. Build y pruebas de límites, edades mixtas, singular/plural, nombre y enlace pasaron. Sigue pendiente el texto del usuario para la franja de 30 a 45 días. Dev encendido.

- Cierre de redacción (2026-11-24): HEAD y frontend Dev `5317013`, con los dos cambios textuales del aviso de más de 45 días. Compilación y estampa Dev verificadas. Dev sigue activo, PS y origin/main en `94035f6`. Pendiente texto de 30 a 45 días.

- Ajuste final de vocabulario (2026-11-24): frontend Dev y HEAD `166dc97`. En el aviso de más de 45 días se usa «productos» en la política de descarte. Build y estampa Dev verificados. Dev activo, PS/origin/main `94035f6`. Pendiente texto de 30 a 45 días.

- Cierre de ambos avisos (2026-11-24): frontend Dev y HEAD `f4d6144`. Texto entregado por el usuario de 30–45 días integrado, con saludo, cuenta y rango variables, negritas, client@, invitación e historial. Pruebas directas de ambas variantes, límites 45/46, edades mixtas y singular/plural, compilación y estampa verificadas. Dev activo, PS/origin/main `94035f6`. Pendiente revisión en Dev.

### Cierre operativo anterior: 2026-11-17 (precios públicos)

- Release `94035f6`: local HEAD, `origin/main`, frontend PS y frontend Dev verificados iguales; todos los assets frontend idénticos antes de detener Dev. Enlace del cliente usa solo precio de venta en cualquier caja, y venta vacía o 0 muestra `GRATIS`. Importes vacíos de la segunda caja se envían como cero al guardar.
- Desplegado únicamente frontend de PS. Backend, PostgreSQL y Redis de PS conservaron exactamente sus contenedores y fechas de inicio. No se reescribieron datos existentes, copiaron datos de Dev ni cambiaron cálculos/reportes. La base conserva sus valores originales; la visualización interpreta venta vacía como cero.
- Pasaron 9 pruebas Node y 7 escenarios públicos de navegador con datos interceptados (sin escrituras): una/dos cajas, venta distinta de compra, venta vacía/cero GRATIS, historial/detalle, rastreo y móvil/escritorio. Revisión visual con frontend-app-builder y Playwright. PS web/API/NPM 200; otros dominios como antes (home 307, n8n/chat 200).
- Los cuatro servicios de Dev quedaron apagados, con datos conservados. Evidencia y anterior imagen frontend para recuperación: `/Users/homeserver/backups/personal-shopper-prod/public-sale-price-94035f6/release.json`.
- No quedan pendientes de este ajuste. MemPalace registra el cierre. Estas notas de cierre se guardan localmente sin crear un commit posterior al release; incorporarlas al siguiente commit de trabajo.

### Cierre anterior: 2026-11-17 (direcciones)

- Release `dfa078c`: corrección del timeout al guardar direcciones de clientes. Local HEAD, `origin/main`, PS y Dev quedaron en esa revisión; archivos frontend y código Python de ambos entornos coincidieron.
- PS permanece funcionando; sus cuatro servicios están encendidos. Los cuatro servicios de Dev quedaron detenidos y sus datos conservados. No se copiaron datos de Dev a PS.
- Pasaron 18 pruebas Django y una prueba de guardar/reabrir desde Clientes en Dev (~651 ms). Preparar la respuesta del cliente afectado en PS tomó ~0.28 s, conservando su dirección. No se cambiaron cálculos ni montos ni se añadieron migraciones para esa corrección.
- Respaldo y evidencia del release: `/Users/homeserver/backups/personal-shopper-prod/client-address-20261117T232207Z/`. El cierre completo también está guardado en MemPalace.
- Pendientes de implementación: ninguno de los trabajos solicitados hasta este cierre. Para el siguiente cambio, revisar el estado actual y encender Dev si se necesita probar; promover a PS solo con autorización correspondiente. Las notas locales de continuidad se actualizaron después del release por petición expresa del usuario, sin cambiar HEAD ni reconstruir servicios.

## Corrección de precio en enlace del cliente (Dev, 2026-11-17)

- El usuario pide mostrar siempre venta en cualquier caja y escribir `GRATIS` para venta 0. Se confirmó que una segunda caja en PS tenía compra capturada y venta vacía; el fallback de la vista pública mostraba indebidamente compra.
- La etiqueta pública ahora usa exclusivamente `client_price`, sin recurrir a `guide_price`. Por aclaración explícita del usuario, venta vacía también equivale a 0: tanto vacía como 0 muestran `GRATIS`. Al guardar la segunda caja, importes vacíos (compra/venta/seguro) se envían como cero, igual que la regla existente de la primera; dimensiones/peso vacíos permanecen opcionales. Se conserva la condición existente de guía/paquetería para el resumen de una sola caja.
- Cambio únicamente de presentación en historial/detalle públicos, compartido por ambas cajas. No reescribe registros existentes ni modifica reportes, saldos o cálculo administrativo; solo normaliza importes vacíos de la segunda caja al guardarla. Regresiones prueban venta distinta a compra, venta faltante y cero numérico/cadena en las dos cajas.
- Usuario autorizó explícitamente desplegar este ajuste menor en PS al terminar y apagar Dev, conservando igualdad de commits. Validación: 9 pruebas Node (precios/payload/reportes) y 7 escenarios de navegador en Dev (una/dos cajas, venta distinta de compra, 0/vacío GRATIS en historial/detalle, rastreo, móvil/escritorio sin desbordamiento ni errores). Los escenarios de navegador usan respuestas de prueba interceptadas, sin escribir datos. Se conserva el diseño usando frontend-app-builder y Playwright por no disponer del navegador integrado.
- Promoción solo frontend con scripts y commit estampado; no reconstruir backend, migrar base ni reescribir precios existentes. Comparar todos los assets Dev/PS y local/origin/stamps; después detener los cuatro servicios Dev. Guardar el resultado y SHA reales en MemPalace sin commit documental posterior que invalide la igualdad.

## Current product state

- Public domain: `https://ps.servidorfs.com/`
- Primary stack: `frontend`, `backend`, `postgres`, `redis`
- Public surface now uses `shopping` / `shoppings`
- Internal Django model names still keep `Mission` / `mission` in some places for DB compatibility
- Desktop web mode exists and is stored per user profile as a layout preference
- Payments by client and by shopping are already implemented
- Overpayments are treated as client credit
- UI copy now prefers `a favor` instead of `credito`
- Public `share/client/...` shows only positive net credit, never debt
- Public `share/client/...` no longer shows tickets
- Public shipment share supports DHL and Estafeta tracking links
- Frontend is no longer a single monolithic section tree:
  - main app sections are split into lazy-loaded section chunks
  - major overlays and modals are split into lazy-loaded component chunks
  - app routes now exist for section-level views such as `/home`, `/clients`, `/shipments`, `/shoppings`, `/calculator`, `/profile`
  - deep link support exists for `home` client views such as `/home/clients/:slug`
- WebSocket updates are now scoped by active section instead of always running everywhere
- Firefox-specific startup mitigations are in place:
  - non-blocking Google Fonts loading
  - reduced compositor-heavy transitions
  - temporary `ff-loading` class during startup
  - no realtime websocket on Firefox
- Shopping Live tab selection must survive realtime refreshes, including responses that started before the operator switched tabs. Resolve selection from the live selected-ID ref at response time, and update that ref immediately on tab clicks. Only fall back to another open shopping if the selected one has closed or disappeared.

## Recent deployed changes

Latest known production commits:

- `f7ff294` Stamp frontend builds with commit SHA
- `aeec8d5` Label shipment products sale total
- `d838f05` Centralize Firefox loading class bootstrap
- `2c12a5b` Restore confirm dialog and tune Firefox startup
- `d12be2d` Fix shipments section media resolver
- `55f5ba7` Fix hook order crash on app boot
- `1b89c4a` Fix split runtime references in app boot
- `171dd99` Fix root boot crash after frontend split
- `64d28fe` Fix clients section phone display crash
- `4d6ca14` Split remaining app overlays and drop dead sections
- `4e9ad6a` Extract product and review overlays
- `d9191cd` Extract client payment modal
- `39e1e80` Extract input dialog and fullscreen image overlays
- `e7f5754` Add section routes and lazy home clients views

## Current frontend split status

The frontend refactor is already in production and is the current base state.

- `frontend/src/App.jsx` was reduced significantly and now coordinates:
  - auth/session bootstrap
  - section routing
  - shared state/context
  - lazy section and modal mounts
- Extracted section chunks currently include:
  - `frontend/src/sections/HomeSection.jsx`
  - `frontend/src/sections/ClientsSection.jsx`
  - `frontend/src/sections/MissionsSection.jsx`
  - `frontend/src/sections/ShipmentsSection.jsx`
  - `frontend/src/sections/CalculatorSection.jsx`
  - `frontend/src/sections/ProfileSection.jsx`
- Extracted overlay/modal chunks currently include:
  - `frontend/src/components/ProductModal.jsx`
  - `frontend/src/components/PaymentModal.jsx`
  - `frontend/src/components/ClientPaymentModal.jsx`
  - `frontend/src/components/ShipmentModal.jsx`
  - `frontend/src/components/ShipmentProductPickerModal.jsx`
  - `frontend/src/components/HomeClientOverlay.jsx`
  - `frontend/src/components/ConfirmDialog.jsx`
  - `frontend/src/components/InputDialog.jsx`
  - `frontend/src/components/FullscreenImageModal.jsx`
  - mission/client/review dialogs extracted during the split
- Shared app helpers/context live in:
  - `frontend/src/utils.js`
  - `frontend/src/AppContext.jsx`

## Current troubleshooting notes

- If the app goes blank after a refactor deploy, check browser console first for runtime chunk errors from extracted sections before touching backend.
- The Cloudflare beacon error:
  - `https://static.cloudflareinsights.com/beacon.min.js ... ERR_ADDRESS_INVALID`
  is external noise and not the primary app crash signal.
- During frontend deploys, `https://ps.servidorfs.com/api/` may return a brief `502` while containers are being recreated; recheck after services settle.
- For rollback, these commits are important recent restore points:
  - `55f5ba7` stable boot fix after split
  - `d12be2d` shipments lazy chunk crash fix
  - `d838f05` current production Firefox/startup baseline

## Working model

As of 2026-11-16, the user works directly in the Mac Mini repo at `/Users/homeserver/docker/personal-shopper` (moved from `/Users/homeserver/Documents/personal-shopper`). Local editing here is explicitly authorized. The Windows/SSH instructions below are legacy references for remote work.

### Shipment payment date

- `Shipment.payment_date` is independent of the immutable creation timestamp. The first evidence upload fills an empty payment date using the upload day in America/Matamoros; an existing manual date is preserved.
- Later evidence uploads, replacements, and deletions do not change the payment date. Operators can correct it in any shipment status, including Shipped and Delivered, using the existing date position on its card. Historical corrections must not alter shipment status, creation date, products, or amounts.
- Both CSV and workbook shipping sections filter and display payment date, falling back to creation date for historical shipments without payment date. Reports fetch all shipments instead of using only the current list page. Amount calculations remain unchanged.
- This feature includes migration `0053_shipment_payment_date`; validate it in Dev. Production promotion requires a separate explicit request and the documented production schema-maintenance procedure.

### Optional second shipment box (Dev, 2026-11-17)

- Rare two-box shipments keep one parent, client, product list, status and payment date. Existing root package fields remain Box 1; nullable `Shipment.second_package` stores validated independent carrier/tracking, purchase/sale costs, insurance, dimensions and weight for Box 2. Migration `0054_shipment_second_package` only adds this optional field; no historical values are rewritten.
- The expanded card has a small add button before the carrier field, on its left (final placement requested by the user for easier access). Box 1/Box 2 tabs reuse the existing fields, with a small two-box marker on the collapsed card. The edit modal also switches between existing boxes. Removing Box 2 applies on Save and can be undone using Reset before saving.
- Public client/shipment detail shows each box's sale price and tracking link; compact client history shows both prices and tracking numbers. Shipping summary displays the sum of base shipping prices, retaining the existing single-box fallback and insurance presentation. Client balances and product/shopping calculations are unchanged.
- CSV and workbook ENVIOS export one row per box, with the shared payment-date filter and independent shipping/insurance purchase/sale values. Envio/Caja/Guia columns identify the rows. No duplicated products or parent shipment records.
- User explicitly authorized copying PS DB and media into Dev. Pre-copy Dev backup and source snapshot are under `/Users/homeserver/backups/personal-shopper-dev/before-two-boxes-sync-20261117-10ba4b9d/`. DB counts matched after restore (95 clients, 127 shipments, 2305 products). Real media are bind mounts on `/Volumes/Seagate20TB/personal_shopper_media/{ps,dev}`; old named-volume sync defaults are obsolete. Copy only PS to Dev, excluding AppleDouble metadata; never restore Dev into PS.
- Backend tests cover exact decimal round trips, preservation of first-box/shared data, partial updates/removal, invalid input and second-guide search. Frontend tests cover two independent report rows and shared month, unchanged single-box semantics and optional package payloads. Validate visual layout/interactions in Dev before handoff. Browser/IAB is unavailable in this session, so use local Playwright Chromium.
- User approved this feature and explicitly requested promotion to PS and shutdown of Dev on 2026-11-17. Production maintenance procedure: first validate Dev and take a restricted custom-format PS database backup with a verified archive listing; retain previous app image IDs for rollback. Apply only additive migration `0054` using the released backend (nullable optional field; no row/data rewrite). Rebuild only app services, validate API/schema, frontend stamp and assets, then verify local/origin/Dev/PS revision parity before stopping all Dev services. Never restore Dev data or images into PS; the Dev example is not transferred.
- Recovery uses the retained previous frontend/backend images if an application rollback is needed; the nullable unused column can remain. Do not restore the database or reverse a migration over live data as a routine code rollback. Production data remain authoritative.
- Record the actual deployment outcome, verified commit, backup location and Dev shutdown in MemPalace. This release note is committed before deployment so no later documentation-only commit invalidates the running stamps. Do not invent second-box costs or send WAHA messages.

### Client address save timeout fix (2026-11-17)

- User reported a timeout saving a client address from Clientes after the two-box release, and explicitly authorized fixing it, deploying the release to PS with matching commits, then stopping Dev.
- Root cause reproduced in Dev: ClientSerializer expands full shipment details independently for every product and every receipt item. A client with 61 products/two receipts exceeded the diagnostic 8-second limit. PATCH saves first, then spends time preparing the response, so an error can appear after the address is already stored.
- ProductItemSerializer now memoizes full shipment detail per serialization context/response and eagerly loads its product/evidence relations once per shipment. The JSON fields/values remain complete; no global cache, schema change, business calculation or address rewrite is introduced. Later requests build a new cache and read current data. Dev read-only reproduction dropped to about 0.25 seconds.
- Regression tests cover large-client address PATCH, unchanged amounts/status/products, complete receipt/product/shipment data, one expansion per shared shipment, different shipment IDs and fresh addresses across requests. Existing shipment/payment-date tests must continue passing.
- Promote only this response-performance fix using the usual parity procedure; never copy Dev data to PS. Capture a PS backup and previous image IDs before replacing app services. Stop all Dev services after verification; record actual release SHA and outcomes in MemPalace without a post-deployment documentation commit.

### Required commit parity when promoting Dev to PS

- Commit the approved changes before building Dev. Never deploy tracked changes that are absent from the stamped commit.
- Validate Dev at that commit, push it to `origin/main`, then deploy PS from the same commit. Both deploy scripts resolve the stamp from HEAD and reject pending tracked changes.
- At the end of every promotion, verify that local HEAD, `origin/main`, and both running frontend stamps match. If they do not, the promotion is not complete; report the mismatch and resolve it.
- Rebuild only the affected services. For frontend-only changes use `./scripts/dev-up.sh --no-deps frontend` and `./scripts/ps-up.sh --no-deps frontend`. Do not rebuild backend or modify databases just to align frontend stamps.
- A backend that was not rebuilt retains its existing version; never claim that every container was rebuilt from the new commit.
- Record the release through its Git commit and verified running stamps. Do not create a follow-up documentation-only commit after deployment just to write its own SHA: that would immediately make HEAD differ from the deployed revision.

## Environment naming

- `ps` means production and points to `ps.servidorfs.com`
- `dev` means test/staging and points to `dev.servidorfs.com`
- `ps` is the only environment that should be treated as live production
- `dev` must be used first for validation whenever possible
- copying production data into `dev` is allowed only when explicitly requested
- **Never overwrite, restore into, replace, or sync the PS database from another environment.** PS is the primary production database and its data is authoritative.
- All database work, testing, and data copies must use `dev` as the target. If a PS database change is ever requested, stop and require an explicit recovery/maintenance procedure; do not infer permission from a request to copy data.

For a parallel `dev` stack, keep the same compose file and change only the environment values per stack:

- `COMPOSE_PROJECT_NAME` or `docker compose -p` to isolate containers, networks, and volumes
- `NPM_UPSTREAM_HOST` to the stack-specific upstream alias, for example `dev-frontend`
- `FRONTEND_BIND_PORT` to a different host port if you want direct host access
- `DJANGO_ALLOWED_HOSTS` to include the matching domain
- `DJANGO_CSRF_TRUSTED_ORIGINS` to include the matching `https://` domain
- `PUBLIC_SHARE_BASE_URL` to the matching public base URL

1. Make code changes locally in:
   - `C:\Users\luis_\OneDrive\Desktop\personal-shopper`
2. Validate locally before pushing:
   - Frontend changes: `npm.cmd run build` or `npx vite build`
   - Backend changes: `python -m py_compile <files>`
3. Commit locally.
   - Keep the release changes in one committed revision and follow the required commit-parity procedure above.
4. Push from Windows to GitHub using the active remote for this clone:
   - usually `git push origin main`
5. SSH from Windows into the Mac Mini through Cloudflare Access.
6. On the Mac Mini, pull the latest code:
   - `git pull origin main`
7. Rebuild only the affected services with Docker Compose.
8. Run migrations if needed.
9. Validate the stack, NPM reachability, the public domain, and the legacy services.

Do not edit production code directly on the Mac Mini unless the user explicitly asks for that.

## Simple deploy request

When `dev` is ready and you want to promote it to production, ask for:

- `deploy dev to ps`

That means:

- validate `dev` one last time
- merge or sync the approved changes to the production branch or production commit
- deploy only to `ps.servidorfs.com`
- keep `dev` intact for future testing

## Repos, remotes, and paths

### Windows

- Repo path: `C:\Users\luis_\OneDrive\Desktop\personal-shopper`
- Active push remote in this clone: `origin`
- `origin` URL:
  - `https://github.com/LFRPuente/personal-shopper.git`

### Mac Mini

- Repo path: `/Users/homeserver/Documents/personal-shopper`
- Pull remote: `origin`
- Current `origin` URL:
  - `git@github.com-personal-shopper:LFRPuente/personal-shopper.git`
- Docker binary:
  - `/usr/local/bin/docker`

## Deploy references

These two files are the canonical operational references and should be read before any deploy:

- [deploy.md](C:/Users/luis_/OneDrive/Desktop/personal-shopper/.agents/workflows/deploy.md)
- [DOCKER_AGENT_GUIDE.md](C:/Users/luis_/OneDrive/Desktop/personal-shopper/DOCKER_AGENT_GUIDE.md)

## Credentials and tooling

Credentials are not stored in this repo and should not be committed here. The repo contains docs and helper scripts, not secrets.

### Windows prerequisites

- `git`
- `OpenSSH` client
- `cloudflared.exe`
- Local SSH key for the `homeserver` account on the Mac Mini

Expected local paths:

- `C:\PROGRA~2\cloudflared\cloudflared.exe`
- `C:\Users\luis_\.ssh\id_ed25519`
- `C:\Users\luis_\.ssh\id_ed25519.pub`

### Mac Mini prerequisites

- SSH access for user `homeserver`
- Repo already cloned at `/Users/homeserver/Documents/personal-shopper`
- GitHub SSH access configured for the remote alias `github.com-personal-shopper`
- Docker available at `/usr/local/bin/docker`

## Agent SSH bootstrap for the Mac Mini

This section is written for the agent to execute, not just as reference text.

Before any remote deploy, the agent must ensure Windows can SSH to `homeserver@ssh.servidorfs.com` through Cloudflare Access.

If any required bootstrap step cannot be completed safely, the agent must stop and tell the user exactly what is missing.

### Agent gate before first remote action

Run these checks on Windows:

```powershell
Test-Path C:\PROGRA~2\cloudflared\cloudflared.exe
Test-Path C:\Users\luis_\.ssh\id_ed25519
Test-Path C:\Users\luis_\.ssh\id_ed25519.pub
ssh -V
```

The agent must follow these rules:

- if `cloudflared.exe` is missing, install it or stop and report that Cloudflare Tunnel is missing
- if `OpenSSH` is missing, install it or stop and report that the Windows SSH client is missing
- if `id_ed25519` or `id_ed25519.pub` is missing, generate the SSH keypair
- if Windows has a keypair but the Mac Mini does not accept it, stop and tell the user that the public key must be installed in `/Users/homeserver/.ssh/authorized_keys`
- the agent must never invent credentials, fabricate access, or write secrets into the repo

### 1. Install the required tools on Windows

You need:

- `OpenSSH` client
- `cloudflared.exe`

Install OpenSSH if needed:

```powershell
Add-WindowsCapability -Online -Name OpenSSH.Client~~~~0.0.1.0
```

Then verify:

```powershell
ssh -V
Test-Path C:\PROGRA~2\cloudflared\cloudflared.exe
```

### 2. Generate your local SSH key

If the key does not exist yet, create it:

```powershell
ssh-keygen -t ed25519 -C "personal-shopper-windows"
```

Accept the default path unless there is a reason not to:

- `C:\Users\luis_\.ssh\id_ed25519`

This should create:

- `C:\Users\luis_\.ssh\id_ed25519`
- `C:\Users\luis_\.ssh\id_ed25519.pub`

### 3. Copy your public key

Show the public key:

```powershell
Get-Content C:\Users\luis_\.ssh\id_ed25519.pub
```

Only the `.pub` content should be shared for installation on the server.
Never commit or paste the private key into this repo.

### 4. Add the public key to the Mac Mini

The public key must be appended to:

- `/Users/homeserver/.ssh/authorized_keys`

If you already have another admin path into the Mac Mini, add it there.

If you do not have any access to the Mac Mini yet, this is the bootstrap rule the agent must follow:

- someone who already has access must add your public key to `/Users/homeserver/.ssh/authorized_keys`
- or they must securely provide you with an approved existing private key outside the repo

The repo alone cannot grant first-time server access.
If this is the blocker, the agent must stop and report it instead of continuing.

Correct permissions on the Mac Mini:

```bash
chmod 700 ~/.ssh
chmod 600 ~/.ssh/authorized_keys
```

### 5. Re-authenticate Cloudflare Access on Windows

Run:

```powershell
C:\PROGRA~2\cloudflared\cloudflared.exe access login https://ssh.servidorfs.com
```

If the browser downloads a certificate instead of saving it automatically, move it manually to:

- `C:\Users\luis_\.cloudflared\cert.pem`

### 6. Test the SSH connection

Use the actual project SSH command:

```powershell
ssh -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=no -o ProxyCommand="C:\PROGRA~2\cloudflared\cloudflared.exe access ssh --hostname %h" homeserver@ssh.servidorfs.com
```

If login works, do a minimal sanity check:

```powershell
$script = @'
whoami
pwd
ls /Users/homeserver/Documents
'@

$script | ssh -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=no -o ProxyCommand="C:\PROGRA~2\cloudflared\cloudflared.exe access ssh --hostname %h" homeserver@ssh.servidorfs.com "tr -d '\r' | /bin/zsh"
```

Expected outcome:

- remote user is `homeserver`
- the repo parent path exists

If SSH still fails here, the agent must not continue to deploy.

### 7. Test project access on the Mac Mini

After SSH works, verify the repo and Git remote:

```powershell
$script = @'
cd /Users/homeserver/Documents/personal-shopper
pwd
git remote -v
'@

$script | ssh -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=no -o ProxyCommand="C:\PROGRA~2\cloudflared\cloudflared.exe access ssh --hostname %h" homeserver@ssh.servidorfs.com "tr -d '\r' | /bin/zsh"
```

Expected remote:

- `origin -> git@github.com-personal-shopper:LFRPuente/personal-shopper.git`

### 8. First real pull test

Once the previous checks pass:

```powershell
$script = @'
cd /Users/homeserver/Documents/personal-shopper
git pull origin main
'@

$script | ssh -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=no -o ProxyCommand="C:\PROGRA~2\cloudflared\cloudflared.exe access ssh --hostname %h" homeserver@ssh.servidorfs.com "tr -d '\r' | /bin/zsh"
```

If this fails, the likely missing piece is GitHub SSH access on the Mac Mini, not Windows SSH access. In that case, follow the GitHub SSH setup in the next section.
If the agent cannot fix that setup safely, it must stop and report the exact missing step.

## SSH command used from Windows

```powershell
ssh -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=no -o ProxyCommand="C:\PROGRA~2\cloudflared\cloudflared.exe access ssh --hostname %h" homeserver@ssh.servidorfs.com
```

For multi-step remote commands, use the pattern we are already using:

```powershell
$script = @'
cd /Users/homeserver/Documents/personal-shopper
git pull origin main
/usr/local/bin/docker compose ps
'@

$script | ssh -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=no -o ProxyCommand="C:\PROGRA~2\cloudflared\cloudflared.exe access ssh --hostname %h" homeserver@ssh.servidorfs.com "tr -d '\r' | /bin/zsh"
```

## Setup guide if something is missing

### If Windows cannot SSH into the Mac Mini yet

The agent must follow the full `Agent SSH bootstrap for the Mac Mini` section above.

That is the single canonical procedure for:

- installing `cloudflared.exe`
- installing the Windows SSH client
- generating `id_ed25519`
- getting the public key into `/Users/homeserver/.ssh/authorized_keys`
- re-authenticating Cloudflare Access
- proving SSH works before any deploy

### If the Mac Mini cannot pull from GitHub

The Mac Mini uses this remote form:

- `git@github.com-personal-shopper:LFRPuente/personal-shopper.git`

That means the Mac Mini needs its own SSH key and alias config for GitHub.

Create a dedicated key on the Mac Mini if needed:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_personal_shopper -C "personal-shopper-mac-mini"
```

Add this SSH config on the Mac Mini:

```sshconfig
Host github.com-personal-shopper
  HostName github.com
  User git
  IdentityFile ~/.ssh/id_ed25519_personal_shopper
  IdentitiesOnly yes
```

Then add the Mac Mini public key as a deploy key or repo key in GitHub and test:

```bash
ssh -T git@github.com-personal-shopper
cd /Users/homeserver/Documents/personal-shopper
git pull origin main
```

### If Docker builds fail in SSH due to a credential helper

Current remote Docker config does not expose a `credsStore`, but if someone adds one later, SSH builds can fail with a missing helper error.

Safe temporary workaround on the Mac Mini:

1. Backup `~/.docker/config.json`
2. Remove the `credsStore` key
3. Run the required `docker compose` command
4. Restore the original config if it was needed for another workflow

Do not commit or copy any Docker auth material into this repo.

## Local validation before push

Typical commands:

```powershell
cd C:\Users\luis_\OneDrive\Desktop\personal-shopper
npm.cmd run build
python -m py_compile backend/api/views.py backend/api/serializers.py backend/api/models.py backend/api/urls.py
git status --short
```

Use only the validations that match the files you changed.

## Remote deploy summary

The deploy is:

1. `git push origin main`
2. SSH to `homeserver@ssh.servidorfs.com`
3. `cd /Users/homeserver/Documents/personal-shopper`
4. `git pull origin main`
5. Rebuild only what changed with `scripts/ps-up.sh`. It injects the checked-out Git SHA into the frontend build, so Settings shows the deployed commit instead of `unknown`:
   - frontend: `./scripts/ps-up.sh frontend`
   - backend: `./scripts/ps-up.sh backend`
   - both: `./scripts/ps-up.sh backend frontend`
6. Run migrations if needed:
   - `/usr/local/bin/docker compose exec -T backend python manage.py migrate`
7. Validate:
   - `/usr/local/bin/docker compose ps`
   - reachability from `npm-app-1` to `ps-frontend`
   - `https://ps.servidorfs.com/`
   - `https://ps.servidorfs.com/api/`
   - `home.servidorfs.com`, `n8n.servidorfs.com`, `chat.servidorfs.com`

## Mandatory frontend commit stamp

Every deploy that rebuilds `frontend` must stamp the build with the exact Git commit checked out on the target host. The version displayed in **Settings** must never be `unknown`.

- For `dev`, use `./scripts/dev-up.sh`; it resolves and exports `VITE_COMMIT_SHA` before Docker builds the frontend.
- For `ps`, use `./scripts/ps-up.sh [services...]`; it resolves and exports `VITE_COMMIT_SHA` before Docker builds the frontend.
- Do not bypass these scripts with a direct `docker compose up --build frontend` command.
- If the commit SHA cannot be resolved, the deployment must stop rather than publish an unversioned frontend.
- After each frontend deploy, verify that the deployed asset contains the output of `git rev-parse --short HEAD` and confirm that Settings displays that same SHA.
- After a PS frontend deployment, verify the same SHA in Dev, PS, local HEAD, and `origin/main`, and report it to the user. The historical production-commit list above is not a live deployment registry.
- The frontend Dockerfile also rejects a blank or `unknown` SHA, so an unversioned frontend cannot be built even if someone bypasses the deploy scripts.

## Non-negotiable rules

- Do not use `docker compose down` as the normal deploy path.
- For a PS frontend rebuild, use `./scripts/ps-up.sh` rather than calling `docker compose up --build` directly; the script is required to stamp the build with its Git commit.
- Do not publish new host ports unless the user explicitly asks for that.
- Do not connect `backend`, `postgres`, or `redis` to `npm_default`.
- NPM for this project must point to `ps-frontend:80`.
- Do not swap NPM to fixed IPs for this app.
- Do not touch unrelated Docker stacks while deploying `personal-shopper`.
- Do not print or commit secrets.
