#!/bin/bash
# Applies an over-the-air update bundle, with a backup and automatic rollback.
# Usage: ota-apply.sh /var/tmp/auroralyte-update.tar.gz      (started by the app through systemd-run, as root)
#  1. checks the bundle's contents   2. backs up the running version   3. applies it (no compiling, no boot-file changes)
#  4. waits for the new app to answer with the new version   5. if it does not, restores the backup
set -uo pipefail
BUNDLE="${1:?bundle path}"
R="${AURORALYTE_FAKE_ROOT:-}"                                   # test hook
APP="$R/opt/auroralyte"; BACKUPS="$R/var/backups/auroralyte"
STATUS="${OTA_STATUS_FILE:-$R/var/lib/auroralyte/ota-status.json}"
HEALTH="${OTA_HEALTH_URL:-http://127.0.0.1:8080/api/info}"
WAIT="${OTA_HEALTH_WAIT:-60}"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
mkdir -p "$(dirname "$STATUS")" "$BACKUPS" "$R/var/log"
exec >> "$R/var/log/auroralyte-ota.log" 2>&1
echo "=== OTA $(date -Is) bundle=$BUNDLE"

sd() { if [ -n "$R" ]; then echo "(test) systemctl $*"; else systemctl "$@"; fi; }
status() {  # result version message
  printf '{"result":"%s","version":"%s","message":"%s","at":%s}\n' "$1" "$2" "${3//\"/\'}" "$(date +%s)" > "$STATUS.tmp" && mv "$STATUS.tmp" "$STATUS"
  [ -n "$R" ] || chown auroralyte:auroralyte "$STATUS" 2>/dev/null || true
}
ver() { sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$1" 2>/dev/null | head -1; }
healthy_with() {  # wait until the app answers with this version
  local want="$1" i; for i in $(seq 1 "$WAIT"); do
    curl -fs --max-time 3 "$HEALTH" 2>/dev/null | grep -Eq "\"version\" *: *\"${want//./\\.}\"" && return 0; sleep 1; done; return 1
}
fail() { echo "FAILED before applying: $1"; status failed "$(ver "$APP/app/package.json")" "$1"; rm -f "$BUNDLE"; exit 1; }

# 1. bundle checks
[ -s "$BUNDLE" ] || fail "The update file is missing or empty."
LIST="$(tar -tzf "$BUNDLE" 2>/dev/null)" || fail "The update file is damaged."
echo "$LIST" | grep -Eq '(^/|(^|/)\.\.(/|$))' && fail "The update file contains unsafe paths."
for need in auroralyte/app/package.json auroralyte/tools/update-pi.sh auroralyte/system/scripts/ota-apply.sh; do
  echo "$LIST" | grep -qx "$need" || fail "The update file is incomplete ($need is missing)."
done
tar -xzf "$BUNDLE" -C "$WORK" || fail "The update file could not be unpacked."
NEWV="$(ver "$WORK/auroralyte/app/package.json")"; OLDV="$(ver "$APP/app/package.json")"
[ -n "$NEWV" ] || fail "The update has no version number."
echo "installed $OLDV -> new $NEWV"

# 2. backup (kept until the next update)
( cd "$R/" && tar -czf "$BACKUPS/rollback.tgz.new" opt/auroralyte/app opt/auroralyte/scripts opt/auroralyte/tap \
    $(ls etc/systemd/system/auroralyte-*.service etc/sudoers.d/auroralyte 2>/dev/null) ) && mv "$BACKUPS/rollback.tgz.new" "$BACKUPS/rollback.tgz" \
  || fail "Could not make a backup first, so nothing was changed."

# 3. apply
AURORALYTE_FAKE_ROOT="$R" bash "$WORK/auroralyte/tools/update-pi.sh" --ota
RC=$?

# 4. verify, 5. roll back if needed
if [ "$RC" = 0 ] && healthy_with "$NEWV"; then
  echo "OK: now running $NEWV"; status ok "$NEWV" "Updated from $OLDV to $NEWV."; rm -f "$BUNDLE"; exit 0
fi
echo "Update did not come up healthy (exit $RC): rolling back to $OLDV"
tar -xzf "$BACKUPS/rollback.tgz" -C "$R/" && { sd daemon-reload; sd restart auroralyte-app.service; sleep 2; sd restart auroralyte-kiosk.service; }
if healthy_with "$OLDV"; then status rolled-back "$OLDV" "Version $NEWV did not start properly, so the previous version $OLDV was restored."; else status failed "$OLDV" "The update failed and the old version did not confirm it was running. Check the Pi."; fi
rm -f "$BUNDLE"; exit 1
