#!/bin/sh
# Arranca KIRIKI OS con Docker en macOS o Linux. La primera vez crea las claves en .env.
set -eu
cd "$(dirname "$0")"
command -v docker >/dev/null || { echo 'Falta Docker. Instálalo desde https://www.docker.com/products/docker-desktop/'; exit 1; }
docker info >/dev/null 2>&1 || { echo 'Docker no está en marcha. Ábrelo y vuelve a intentarlo.'; exit 1; }
umask 077
touch .env
grep -q '^POSTGRES_PASSWORD=.' .env || printf '\nPOSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 16)" >> .env
grep -q '^KIRIKI_ENCRYPTION_KEY=.' .env || printf '\nKIRIKI_ENCRYPTION_KEY=%s\n' "$(openssl rand -base64 32)" >> .env
docker compose up --build -d
for _ in $(seq 90); do
  if docker compose exec -T app node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" 2>/dev/null; then
    echo 'KIRIKI OS está en marcha: http://localhost:3000'
    exit 0
  fi
  sleep 1
done
echo 'KIRIKI OS no responde. Mira el motivo con: docker compose logs app'
exit 1
