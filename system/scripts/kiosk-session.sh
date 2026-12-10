#!/bin/bash
# Runs inside the Cage Wayland session as the first client: applies the saved display mode, then starts Chromium.
ENVF=/var/lib/auroralyte/display.env
MODE=auto; OUTPUT=
[ -f "$ENVF" ] && . "$ENVF"
if [ "$MODE" != "auto" ] && command -v wlr-randr >/dev/null 2>&1; then
  O="${OUTPUT:-$(wlr-randr 2>/dev/null | awk '/^[^ ]/{print $1; exit}')}"
  if [ -n "$O" ]; then
    wlr-randr --output "$O" --mode "$MODE" 2>/dev/null || wlr-randr --output "$O" --custom-mode "$MODE" 2>/dev/null || true
  fi
fi
exec /usr/bin/chromium \
  --kiosk --noerrdialogs --disable-infobars --no-first-run \
  --ozone-platform=wayland --touch-events=enabled --force-device-scale-factor=1 \
  --disable-pinch --overscroll-history-navigation=0 \
  --check-for-update-interval=31536000 \
  --user-data-dir=/var/lib/auroralyte/chromium \
  "http://127.0.0.1:8080/?kiosk=1"
