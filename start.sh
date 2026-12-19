#!/bin/sh
set -eu
cd "$(dirname "$0")"
docker info >/dev/null
docker compose version
if [ ! -e .env ]; then
  (umask 077; set -C; password=$(openssl rand -hex 24); printf 'DB_PASSWORD=%s\n' "$password" > .env)
fi
docker compose up -d --build --wait
docker compose ps
curl --retry 6 --retry-connrefused -fsS http://127.0.0.1:8081/api/health
echo
