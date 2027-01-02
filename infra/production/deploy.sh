#!/bin/sh
# Builds, checks, backs up, migrates and starts. Safe to run again for each update.
set -eu
cd "$(dirname "$0")/../.."
[ -f .env.production ] || { echo "Run this first: sh infra/production/setup.sh app.example.com"; exit 1; }
chmod 600 .env.production
mkdir -p control
version="$(git rev-parse --short HEAD 2>/dev/null || date -u +%Y%m%d%H%M)"
export IMAGE="growthpilot:$version" BACKUP_IMAGE="growthpilot-backup:$version"
compose() { docker compose -f compose.production.yaml --env-file .env.production "$@"; }
if [ "${1:-}" != rollback ]; then
  echo "1. Build $IMAGE"
  docker build -q -f infra/production/Dockerfile --target app -t "$IMAGE" .
  docker build -q -f infra/production/Dockerfile --target backup -t "$BACKUP_IMAGE" .
else
  version="${2:?Usage: deploy.sh rollback VERSION}"
  export IMAGE="growthpilot:$version" BACKUP_IMAGE="growthpilot-backup:$version"
  docker image inspect "$IMAGE" "$BACKUP_IMAGE" >/dev/null
fi
echo "2. Check the settings"
docker run --rm -u 0 -v "$PWD/.env.production:/settings:ro" "$IMAGE" node dist/infra/environment.js /settings
compose config -q
running="$(compose ps -q postgres)"
if [ -n "$running" ]; then
  echo "3. Back up before changing anything"
  compose run --rm --no-deps backup backup.sh once
else
  existing="$(docker volume ls -q --filter label=com.docker.compose.project=growthpilot-production --filter label=com.docker.compose.volume=pgdata)"
  if [ -n "$existing" ]; then
    echo "Existing database volume detected. Start postgres and verify its backup before upgrading."
    exit 1
  fi
  echo "3. First start, nothing to back up"
fi
echo "4. Start"
compose up -d --wait --remove-orphans
domain="$(sed -n 's/^DOMAIN=//p' .env.production)"
echo "5. Test https://$domain"
for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
  if code="$(curl -fsS --connect-timeout 4 --max-time 10 ${CURL_OPTIONS:-} -o /dev/null -w "%{http_code}" "https://$domain:${HTTPS_PORT:-443}/api/ready" 2>/dev/null)" && [ "$code" = 200 ]; then
    docker tag "$IMAGE" growthpilot:latest
    docker tag "$BACKUP_IMAGE" growthpilot-backup:latest
    echo "Running: https://$domain, version $version"
    # Each update leaves an image behind. This one and the two before it stay, for
    # a rollback. The others would fill the disk.
    if [ "${1:-}" != rollback ]; then
      docker image ls growthpilot --format '{{.Tag}}' | grep -vxF -e latest -e "$version" | tail -n +3 | while read -r old; do
        docker image rm "growthpilot:$old" "growthpilot-backup:$old" >/dev/null 2>&1 || true
      done
    fi
    exit 0
  fi
  sleep 5
done
echo "The site does not answer yet. Check DNS and ports 80 and 443, then: docker compose -f compose.production.yaml --env-file .env.production logs --tail 50"
exit 1
