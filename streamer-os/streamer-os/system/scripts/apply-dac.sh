#!/bin/bash
# Usage: apply-dac.sh <overlay|none>
# Rewrites the managed block in /boot/firmware/config.txt. A reboot is required afterwards.
set -euo pipefail
OVERLAY="${1:?overlay name or 'none'}"
CFG=/boot/firmware/config.txt
if [ "$OVERLAY" != none ] && ! [[ "$OVERLAY" =~ ^[A-Za-z0-9_,=.-]+$ ]]; then
  echo "invalid overlay" >&2; exit 2
fi
[ -f "$CFG.streamer-backup" ] || cp "$CFG" "$CFG.streamer-backup"
sed -i '/^# >>> streamer-dac/,/^# <<< streamer-dac/d' "$CFG"
if [ "$OVERLAY" != none ]; then
  {
    echo "# >>> streamer-dac (managed by Streamer OS)"
    echo "[all]"
    echo "dtoverlay=$OVERLAY"
    echo "# <<< streamer-dac"
  } >> "$CFG"
fi
echo "ok: $OVERLAY"
