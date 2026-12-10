#!/bin/bash
# Usage: set-airplay.sh <alsa-card-id|none> <fixed|phone>      (run as root through sudo)
# Chooses the DAC the AirPlay receiver plays to and whether the phone's volume slider is honoured.
set -euo pipefail
CARD="${1:?card id or 'none'}"; VOL="${2:-fixed}"
CONF=/etc/auroralyte/shairport-sync.conf; ENVF=/etc/auroralyte/airplay.env
BIN="${SHAIRPORT_BIN:-/usr/local/bin/shairport-sync}"; CARDS="${ASOUND_CARDS:-/proc/asound/cards}"
if [ "$CARD" = none ]; then
  systemctl disable --now auroralyte-airplay.service 2>/dev/null || true
  rm -f "$ENVF"; echo "airplay off"; exit 0
fi
[[ "$CARD" =~ ^[A-Za-z0-9_-]+$ ]] || { echo "invalid card id" >&2; exit 2; }
[ "$CARD" != Loopback ] || { echo "choose your DAC, not the loopback" >&2; exit 4; }
[[ "$VOL" == fixed || "$VOL" == phone ]] || { echo "invalid volume mode" >&2; exit 2; }
grep -qE "\[$CARD +\]:|\[$CARD\]:" "$CARDS" || { echo "card $CARD not found" >&2; exit 3; }
[ -x "$BIN" ] || { echo "AirPlay is not installed in this image" >&2; exit 5; }
ign=yes; [ "$VOL" = phone ] && ign=no
mkdir -p /etc/auroralyte
cat > "$CONF" <<CONF
// Written by Auroralyte (set-airplay.sh). Change the settings from the touchscreen rather than editing this file.
general = {
  name = "Auroralyte";
  output_backend = "alsa";
  // "yes": the phone's volume slider is ignored and the music is sent unchanged (bit-perfect). Use the volume of your amplifier.
  ignore_volume_control = "${ign}";
};
alsa = {
  output_device = "hw:${CARD}";
};
sessioncontrol = {
  // The DAC can only serve one player at a time: Roon Bridge steps aside while AirPlay plays and returns afterwards
  run_this_before_play_begins = "/opt/auroralyte/scripts/airplay-hook.sh begin";
  run_this_after_play_ends = "/opt/auroralyte/scripts/airplay-hook.sh end";
  wait_for_completion = "yes";
  allow_session_interruption = "yes";
};
metadata = {
  enabled = "yes";
  include_cover_art = "yes";
  pipe_name = "/run/auroralyte-airplay/metadata";
  pipe_timeout = 5000;
};
CONF
echo "AIRPLAY_CARD=$CARD" > "$ENVF"
systemctl enable nqptp.service auroralyte-airplay.service 2>/dev/null || true
systemctl restart nqptp.service 2>/dev/null || true
systemctl restart auroralyte-airplay.service
echo "airplay -> $CARD ($VOL)"
