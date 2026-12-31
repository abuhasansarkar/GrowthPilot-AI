#!/bin/sh
# Encrypts a full database copy on a schedule and keeps one outside this server.
set -eu
umask 077
if [ -z "${BACKUP_KEY:-}" ]; then
  echo "BACKUP_KEY is empty, so backups are off."
  if [ "${1:-}" = once ]; then exit 1; fi
  exec sleep infinity
fi
# Copies new pictures. A removed one stays as long as the backups that name it.
pictures() {
  [ -n "${S3_BUCKET:-}" ] && [ -n "${S3_SECRET_ACCESS_KEY:-}" ] || return 0
  export RCLONE_CONFIG_MEDIA_TYPE=s3 RCLONE_CONFIG_MEDIA_PROVIDER=Cloudflare RCLONE_CONFIG_MEDIA_REGION=auto
  address="${S3_ENDPOINT%/}"
  export RCLONE_CONFIG_MEDIA_ENDPOINT="${address%/"$S3_BUCKET"}"
  export RCLONE_CONFIG_MEDIA_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID" RCLONE_CONFIG_MEDIA_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY"
  removed="offsite:$OFFSITE_BUCKET/removed"
  rclone sync "media:$S3_BUCKET/media" "offsite:$OFFSITE_BUCKET/media" --backup-dir "$removed/$(date -u +%Y%m%d)"
  last="$(date -u -d "@$(($(date +%s) - ${BACKUP_OFFSITE_DAYS:-30} * 86400))" +%Y%m%d)"
  rclone lsf --dirs-only "$removed" | while read -r day; do
    if [ "${day%/}" -lt "$last" ]; then rclone purge "$removed/${day%/}"; fi
  done
}
once() {
  work="$(mktemp -d /backups/.backup.XXXXXXXX)"
  trap 'rm -f "$work/plain.part" "$work/encrypted.part" "$work/erased.part"; rmdir "$work"' EXIT
  name="growthpilot-$(date -u +%Y%m%dT%H%M%SZ)-${work##*.}.dump.enc"
  pg_dump -Fc -d "$DATABASE" -f "$work/plain.part"
  # A copy that cannot be listed is not a backup.
  pg_restore -l "$work/plain.part" >/dev/null
  openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_KEY \
    -in "$work/plain.part" -out "$work/encrypted.part"
  rm -f "$work/plain.part"
  mv "$work/encrypted.part" "/backups/$name"
  # A restore uses this newer list to remove erased workspaces again.
  psql -d "$DATABASE" -Atqc "SELECT workspace_id FROM erasures ORDER BY 1" >"$work/erased.part"
  mv "$work/erased.part" /backups/erased.txt
  find /backups -maxdepth 1 -name 'growthpilot-*.dump.enc' -mtime +"${BACKUP_LOCAL_DAYS:-3}" -delete
  touch /backups/last-success
  if [ -n "${OFFSITE_BUCKET:-}" ]; then
    rclone copyto "/backups/$name" "offsite:$OFFSITE_BUCKET/$name"
    rclone copyto /backups/erased.txt "offsite:$OFFSITE_BUCKET/erased.txt"
    rclone delete "offsite:$OFFSITE_BUCKET" --include 'growthpilot-*.dump.enc' --min-age "${BACKUP_OFFSITE_DAYS:-30}d"
    pictures
    touch /backups/last-offsite
  fi
  echo "Backup $name is complete."
}
if [ "${1:-}" = once ]; then
  once
  exit 0
fi
while true; do
  # A failure is reported by the monitor, and the next round tries again.
  backup.sh once || echo "Backup failed."
  sleep $((${BACKUP_MINUTES:-60} * 60))
done
