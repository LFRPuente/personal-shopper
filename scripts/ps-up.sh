#!/bin/sh
set -eu

ROOT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
DOCKER_BIN="${DOCKER_BIN:-/usr/local/bin/docker}"

if [ ! -x "$DOCKER_BIN" ]; then
  DOCKER_BIN="$(command -v docker || true)"
fi

if [ -z "${DOCKER_BIN:-}" ] || [ ! -x "$DOCKER_BIN" ]; then
  echo "Docker binary not found."
  echo "Set DOCKER_BIN or ensure docker is installed."
  exit 1
fi

if ! grep -Eq '^DJANGO_SECRET_KEY=.{32,}' "$ROOT_DIR/.env" 2>/dev/null; then
  echo "Missing a private DJANGO_SECRET_KEY (32+ characters) in $ROOT_DIR/.env; nothing was changed."
  exit 1
fi

cd "$ROOT_DIR"
if ! git diff --quiet HEAD --; then
  echo "Commit tracked changes before deploying so the build matches its Git commit."
  exit 1
fi
VITE_COMMIT_SHA="$(git rev-parse --short HEAD 2>/dev/null || true)"

if [ -z "$VITE_COMMIT_SHA" ]; then
  echo "Unable to determine the current Git commit; frontend build aborted."
  exit 1
fi

export VITE_COMMIT_SHA
"$DOCKER_BIN" compose up -d --build "$@"
