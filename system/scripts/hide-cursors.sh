#!/bin/bash
# Makes every installed mouse-cursor theme invisible by pointing all its cursor images at a transparent one.
# Idempotent: safe to re-run (an apt hook re-runs it after package updates). Usage: hide-cursors.sh [rootfs]
set -euo pipefail
ROOT="${1:-}"
BLANK=/usr/share/auroralyte/icons/default/cursors/left_ptr
[ -e "$ROOT$BLANK" ] || { echo "transparent cursor missing: $ROOT$BLANK" >&2; exit 1; }
changed=0
for d in "$ROOT"/usr/share/icons/*/cursors; do
  [ -d "$d" ] || continue
  case "$d" in */icons/blank/cursors) continue ;; esac
  theme="$(basename "$(dirname "$d")")"
  bak="$ROOT/var/backups/auroralyte-cursors/$theme.tgz"
  if [ ! -f "$bak" ] && ! find "$d" -maxdepth 1 -lname "$BLANK" -print -quit | grep -q .; then
    mkdir -p "$(dirname "$bak")"
    tar -C "$(dirname "$d")" -czf "$bak" cursors
  fi
  for f in "$d"/*; do
    [ -e "$f" ] || [ -L "$f" ] || continue
    if [ -d "$f" ] && [ ! -L "$f" ]; then continue; fi
    [ "$(readlink "$f" 2>/dev/null || true)" = "$BLANK" ] && continue
    ln -sfn "$BLANK" "$f"; changed=$((changed+1))
  done
done
echo "cursor images made invisible: $changed"
