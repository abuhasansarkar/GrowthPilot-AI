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
# Check the copy of the pictures without a database or a storage.
mkdir -p "$tmp/copies" "$tmp/tools"
sed 's|/backups|./copies|g' infra/production/backup.sh >"$tmp/backup.sh"
for tool in pg_dump pg_restore openssl psql rclone; do
  cat >"$tmp/tools/$tool" <<'EOF'
#!/bin/sh
echo "${0##*/} $*" >>calls
echo "${RCLONE_CONFIG_MEDIA_ENDPOINT:-}" >>addresses
case "${0##*/} $1" in
  pg_dump*) while [ "$1" != -f ]; do shift; done; : >"$2" ;;
  openssl*) while [ "$1" != -out ]; do shift; done; : >"$2" ;;
  "rclone sync") [ "${BROKEN:-}" != yes ] ;;
  "rclone lsf") printf '20200101/\n%s/\n' "$(date -u +%Y%m%d)" ;;
esac
EOF
  chmod +x "$tmp/tools/$tool"
done
(
  cd "$tmp"
  export PATH="$PWD/tools:$PATH" DATABASE=x BACKUP_KEY=x OFFSITE_BUCKET=copies
  sh backup.sh once
  if grep -q 'rclone sync' calls; then exit 1; fi
  export S3_ENDPOINT=https://storage.invalid/pictures/ S3_BUCKET=pictures
  export S3_ACCESS_KEY_ID=x S3_SECRET_ACCESS_KEY=x
  rm copies/last-offsite
  if BROKEN=yes sh backup.sh once; then exit 1; fi
  [ ! -e copies/last-offsite ]
  sh backup.sh once
  [ -e copies/last-offsite ]
  grep -q 'rclone sync media:pictures/media offsite:copies/media --backup-dir offsite:copies/removed/' calls
  [ "$(grep 'rclone purge' calls)" = "rclone purge offsite:copies/removed/20200101" ]
  [ "$(tail -n 1 addresses)" = https://storage.invalid ]
  rm calls
)
echo "Picture copy rehearsal passed"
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
