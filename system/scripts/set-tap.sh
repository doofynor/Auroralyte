#!/bin/bash
# Usage: set-tap.sh <alsa-card-id|none>
# Chooses which sound card the audio tap forwards the Loopback signal to (your DAC).
set -euo pipefail
CARD="${1:?card id or 'none'}"
ENVF=/etc/auroralyte/tap.env
if [ "$CARD" = none ]; then
  systemctl disable --now auroralyte-tap.service 2>/dev/null || true
  rm -f "$ENVF"
  # remove the loopback card so Roon stops listing it (fails harmlessly while Roon is still playing into it)
  modprobe -r snd-aloop 2>/dev/null || echo "note: the loopback is still in use; stop playback in Roon, it disappears after the next restart" >&2
  echo "tap off"; exit 0
fi
[[ "$CARD" =~ ^[A-Za-z0-9_-]+$ ]] || { echo "invalid card id" >&2; exit 2; }
[ "$CARD" != Loopback ] || { echo "cannot forward to the loopback itself" >&2; exit 4; }
grep -qE "\[$CARD +\]:|\[$CARD\]:" /proc/asound/cards || { echo "card $CARD not found" >&2; exit 3; }
modprobe snd-aloop 2>/dev/null || true
mkdir -p /etc/auroralyte
echo "TAP_CARD=$CARD" > "$ENVF"
systemctl enable auroralyte-tap.service 2>/dev/null || true
systemctl restart auroralyte-tap.service
echo "tap -> $CARD"
