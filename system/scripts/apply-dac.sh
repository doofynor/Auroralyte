#!/bin/bash
# Usage: apply-dac.sh <overlay|none>
# Rewrites the managed block in /boot/firmware/config.txt. A reboot is required afterwards.
set -euo pipefail
OVERLAY="${1:?overlay name or 'none'}"
CFG=/boot/firmware/config.txt
if [ "$OVERLAY" != none ] && ! [[ "$OVERLAY" =~ ^[A-Za-z0-9_,=.-]+$ ]]; then
  echo "invalid overlay" >&2; exit 2
fi
[ -f "$CFG.auroralyte-backup" ] || cp "$CFG" "$CFG.auroralyte-backup"
sed -i '/^# >>> auroralyte-dac/,/^# <<< auroralyte-dac/d' "$CFG"
if [ "$OVERLAY" != none ]; then
  {
    echo "# >>> auroralyte-dac (managed by Auroralyte)"
    echo "[all]"
    echo "dtoverlay=$OVERLAY"
    echo "# <<< auroralyte-dac"
  } >> "$CFG"
fi
echo "ok: $OVERLAY"
