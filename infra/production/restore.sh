#!/bin/sh
# Restores a backup into a NEW database, so the running one is never touched.
# Usage: restore.sh FILE NEW_DATABASE
set -eu
umask 077
name="$(basename "${1:?Name a backup file}")"
target="${2:?Name a new database, for example growthpilot_restored}"
case "$target" in *[!a-z0-9_]* | growthpilot | postgres) echo "Choose another new name."; exit 2 ;; esac
case "$name" in growthpilot-*.dump.enc) ;; *) echo "Choose a GrowthPilot archive."; exit 2 ;; esac
work="$(mktemp -d /backups/.restore.XXXXXXXX)"
trap 'rm -f "$work/restore.part" "$work/archive" "$work/erased.txt"; rmdir "$work"' EXIT
archive="/backups/$name"
ledger=/backups/erased.txt
if [ ! -f "$archive" ]; then
  echo "Fetching the copy from outside this server."
  archive="$work/archive"
  ledger="$work/erased.txt"
  rclone copyto "offsite:${OFFSITE_BUCKET:?}/$name" "$archive"
  rclone copyto "offsite:$OFFSITE_BUCKET/erased.txt" "$ledger"
fi
[ -r "$ledger" ] || { echo "Missing erasure ledger. Restore stopped."; exit 1; }
if grep -Evq '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' "$ledger"; then echo "Invalid erasure ledger."; exit 1; fi
ids="$(paste -sd, "$ledger")"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_KEY \
  -in "$archive" -out "$work/restore.part"
createdb -T template0 "$target"
pg_restore --exit-on-error -d "$target" "$work/restore.part"

psql -d "$target" -v ON_ERROR_STOP=1 -Atqc "SELECT 'Erased workspaces removed again: '||repeat_erasures(array(SELECT workspace_id FROM erasures)||'{$ids}'::uuid[])"
psql -d "$target" -v ON_ERROR_STOP=1 -Atqc "SELECT 'Workspaces: '||count(*) FROM workspaces" \
  -c "SELECT 'Reviews: '||count(*) FROM reviews" \
  -c "SELECT 'Deliveries still waiting: '||count(*) FROM outbox WHERE state IN ('ready','leased')"
echo "Restored into $target. Nothing uses it until you switch POSTGRES_DB."
