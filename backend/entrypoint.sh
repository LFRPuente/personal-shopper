#!/bin/sh
set -eu

python manage.py migrate --noinput

WORKERS="${BACKEND_WORKERS:-2}"
CHANNEL_BACKEND="${CHANNEL_LAYER_BACKEND:-redis}"

# Multiple workers require a shared Redis channel layer so WebSocket notices
# cross between processes. Fall back safely to 1 worker if inmemory is forced.
if [ "$CHANNEL_BACKEND" != "redis" ] && [ "$WORKERS" -gt 1 ] 2>/dev/null; then
  echo "WARNING: CHANNEL_LAYER_BACKEND=$CHANNEL_BACKEND does not support multiple workers; forcing BACKEND_WORKERS=1." >&2
  WORKERS=1
fi

exec uvicorn backend.asgi:application \
  --host 0.0.0.0 \
  --port 8000 \
  --workers "$WORKERS" \
  --proxy-headers \
  --forwarded-allow-ips "*"
