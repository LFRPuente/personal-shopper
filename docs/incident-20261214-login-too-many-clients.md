# Incidente 2026-12-14 — No se puede iniciar sesión (Postgres "too many clients")

**Estado:** RESUELTO 2026-12-14 ~18:50 UTC (ver "Corrección aplicada" al final)
**Entorno:** Producción (`personal-shopper`, ps.servidorfs.com)
**Detectado:** 2026-12-14 ~18:43 UTC (12:43 hora local)

## Síntoma
- El login falla: `POST /api/token/` devuelve **500**.
- Todas las demás llamadas a la API también devuelven 500 (`/api/clients/`, `/api/shipments/`, ...).
- El último login exitoso en los logs: 2026-12-11 15:27 UTC.

## Error
Backend (`personal-shopper-backend-1`):
```
django.db.utils.OperationalError: connection failed: connection to server at "172.16.120.3",
port 5432 failed: FATAL:  sorry, too many clients already
```
Postgres (`personal-shopper-postgres-1`):
```
2026-12-14 18:43:10.297 UTC FATAL:  sorry, too many clients already
```
Hasta las 18:45 UTC ya había 254 de estos errores en el log del backend.

## Evidencia
| Revisión | Resultado |
|---|---|
| Contenedores | Todos los de prod están arriba (postgres/redis "healthy"); los de dev están apagados |
| Conexiones abiertas a Postgres | **100** (= el `max_connections` por defecto de Postgres) |
| Origen de las conexiones | Las 100 vienen de `172.16.120.4` = `personal-shopper-backend-1` |
| Estado de las conexiones | Las 100 están **`idle`** (abiertas pero sin hacer nada) |
| `psql` dentro del contenedor de Postgres | También rechazado, porque no queda ningún espacio libre |
| Tráfico del backend el 14/Dic (UTC) | 15h: 43 · 16h: 31 · 17h: 312 · 18h: 750 peticiones; las conexiones se fueron acumulando con el tráfico |
| Backend arrancado | 2026-12-10 04:59 UTC · Postgres arrancado 2026-12-11 10:01 UTC |

## Causa raíz (probable)
Fuga de conexiones persistentes de Django corriendo bajo **ASGI/Daphne**:
- El backend corre con `daphne ... backend.asgi:application` (`backend/Dockerfile`).
- `DB_CONN_MAX_AGE=60` (en `docker-compose.yml` y `backend/backend/settings.py`) activa las conexiones persistentes.
- Con ASGI, las vistas síncronas corren en hilos de un thread pool. Cada hilo guarda su propia
  conexión persistente, y Django no cierra/recicla bien esas conexiones fuera del ciclo de petición
  de WSGI. Así que las conexiones `idle` se van acumulando hasta llenar `max_connections` (100).
- No hay pooler (PgBouncer / pool de psycopg) ni un `max_connections` ajustado a esto.

## Configuración relevante
- Carpeta del proyecto: `/Users/homeserver/docker/personal-shopper` (se movió desde `~/Documents/personal-shopper`)
- Archivos de compose: `docker-compose.yml` + `docker-compose.local.yml`
- `backend/backend/settings.py` líneas 44 y 69: `'CONN_MAX_AGE': int(os.getenv('DB_CONN_MAX_AGE', '60'))`

> Nota: en producción `.env` ya tenía `DB_CONN_MAX_AGE=5` (no 60) y aun así se fugaron las conexiones,
> lo que confirma que bajo Daphne las conexiones persistentes nunca se cierran sin importar el valor.

## Opciones de corrección consideradas
1. **Solución rápida:** reiniciar el contenedor del backend (`docker compose restart backend`) para liberar las
   100 conexiones. Restablece el servicio, pero el problema va a volver.
2. **Solución real:** poner `DB_CONN_MAX_AGE=0` (no reutilizar conexiones bajo ASGI) y recrear el backend.
3. Opcional/adicional: usar el pool nativo de psycopg 3 (`OPTIONS: {"pool": {...}}`, Django ≥5.1) con
   `CONN_MAX_AGE=0`, o poner PgBouncer delante; agregar `CONN_HEALTH_CHECKS=True`.
4. Opcional: configurar un tiempo de espera para conexiones `idle` del lado de Postgres
   (`idle_session_timeout`) como red de seguridad.

## Corrección aplicada (opciones 2 + 4)
| Archivo | Cambio |
|---|---|
| `.env`, `dev.env` | `DB_CONN_MAX_AGE=5` → `0` |
| `docker-compose.yml` (backend) | valor por defecto `DB_CONN_MAX_AGE` `60` → `0` |
| `backend/backend/settings.py` | valor por defecto de `CONN_MAX_AGE` `60` → `0`; se agregó `CONN_HEALTH_CHECKS: True` |
| `docker-compose.yml` (postgres) | `idle_session_timeout=5min` e `idle_in_transaction_session_timeout=5min` (configurables con `POSTGRES_IDLE_SESSION_TIMEOUT` / `POSTGRES_IDLE_IN_TX_TIMEOUT`) |
| `backend/.env.example` | Nota: mantener 0 bajo Daphne |

Se aplicó con `docker compose -p personal-shopper up -d --build postgres backend` (los datos se conservaron en el volumen).

### Verificación
- Configuración activa: `CONN_MAX_AGE=0`, `CONN_HEALTH_CHECKS=True`; Postgres `idle_session_timeout=5min`, `idle_in_transaction_session_timeout=5min`.
- La app volvió a responder 200 de inmediato (había usuarios reales conectados).
- Prueba de carga: 1500 peticiones autenticadas, 60 en paralelo, a `/api/reviews/unread-summary/` →
  **1500 × 200 en 6.6 s**, pico de **46** conexiones, y **3 s después volvió a 1**. Antes se quedaban 100 abiertas para siempre.
- Costo: cada petición abre una conexión nueva (~unos ms en la red local de Docker); no se notó en la prueba.

### Seguimiento (opcional)
- Si algún día hay mucha más concurrencia, considerar el pool de psycopg 3 / PgBouncer (opción 3) para limitar el máximo de conexiones.
