#!/bin/sh
# Run copies with stubbed Docker and curl functions, never a real deployment.
set -eu
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/infra/production"
sed 's|^cd .*|cd "$tmp"|' infra/production/deploy.sh >"$tmp/infra/production/deploy.sh"
echo 'DOMAIN=example.invalid' >"$tmp/.env.production"
script="$tmp/infra/production/deploy.sh"
for file in infra/production/*.sh; do sh -n "$file"; done
if BACKUP_KEY="" sh infra/production/backup.sh once; then exit 1; fi
run_case() (
  mode="$1"
  log="$tmp/$mode"
  : > "$log"
  docker() {
    echo "$*" >> "$log"
    case "$*" in
      "volume ls"*) if [ "$mode" = stopped ]; then echo old_volume; fi ;;
      *"ps -q postgres") if [ "$mode" != stopped ]; then echo active; fi ;;
      *"backup.sh once") if [ "$mode" = backup_failed ]; then return 1; fi ;;
    esac
    return 0
  }
  curl() { if [ "$mode" = redirect ]; then printf 302; else printf 200; fi; }
  sleep() { :; }
  set -- rollback rehearsal
  . "$script"
)
# Preserve errexit in the isolated deployment subshell.
for mode in stopped backup_failed redirect healthy; do
  result=0
  set +e
  (set -e; run_case "$mode") >"$tmp/output" 2>&1
  result=$?
  set -e
  if [ "$mode" = healthy ]; then
    [ "$result" = 0 ]
    grep -q "tag growthpilot:rehearsal growthpilot:latest" "$tmp/$mode"
  else
    [ "$result" != 0 ]
    if grep -q '^tag ' "$tmp/$mode"; then exit 1; fi
    if [ "$mode" != redirect ] && grep -q 'up -d' "$tmp/$mode"; then exit 1; fi
  fi
done
echo "Deployment rehearsal passed"
# Check erasure handling without a database, archive contents or remote storage.
mkdir -p "$tmp/backups" "$tmp/bin"
sed 's|/backups/|./backups/|g' infra/production/restore.sh >"$tmp/restore.sh"
for tool in createdb pg_restore openssl psql rclone; do
  printf '%s\n' '#!/bin/sh' 'echo "$0" >>calls' 'exit 0' >"$tmp/bin/$tool"
  chmod +x "$tmp/bin/$tool"
done
(
  cd "$tmp"
  export PATH="$PWD/bin:$PATH"
  touch backups/growthpilot-test.dump.enc
  if sh restore.sh growthpilot-test.dump.enc scratch; then exit 1; fi
  echo invalid >backups/erased.txt
  if sh restore.sh growthpilot-test.dump.enc scratch; then exit 1; fi
  [ ! -e calls ]
  echo '11111111-1111-4111-8111-111111111111' >backups/erased.txt
  sh restore.sh growthpilot-test.dump.enc scratch
  grep -q 'createdb' calls
  grep -q 'pg_restore' calls
)
echo "Restore rehearsal passed"
