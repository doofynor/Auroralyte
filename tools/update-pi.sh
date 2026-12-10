#!/bin/bash
# Updates an already-running Auroralyte Pi to this version without re-flashing.
#   sudo bash auroralyte/tools/update-pi.sh [--rebuild] [--ota]
#   --rebuild  recompile AirPlay 2 and the meter tap even if they are already installed (slow, hard on the SD card)
#   --ota      used by the in-app updater: no package installs, no compiling, no boot-file changes
# By default heavy compiling happens only when something is missing or its recipe changed, and never while the
# Pi reports under-voltage.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo"; exit 1; }
SRC="$(cd "$(dirname "$0")/.." && pwd)"
R="${AURORALYTE_FAKE_ROOT:-}"                 # test hook: install under this folder instead of the real system
sys() { if [ -n "$R" ]; then echo "  (test run, skipped) $*"; else "$@"; fi; }
OTA=0; REBUILD=0
for a in "$@"; do case "$a" in --ota) OTA=1 ;; --rebuild) REBUILD=1 ;; esac; done
APP="$R/opt/auroralyte"; STAMPS="$APP/.stamps"

power_ok() {   # false if the Pi has reported under-voltage (now, or since boot)
  command -v vcgencmd >/dev/null 2>&1 || return 0
  local t; t="$(vcgencmd get_throttled 2>/dev/null | cut -d= -f2)"; t=$(( ${t:-0} )) 2>/dev/null || t=0
  (( (t & 0x1) == 0 && (t & 0x10000) == 0 ))
}

echo "==> Copying files (the old version is kept until the new one is in place)"
install -d "$APP" "$APP/scripts" "$APP/tap" "$STAMPS" "$R/etc/systemd/system" "$R/etc/modprobe.d" "$R/etc/udev/rules.d" "$R/etc/sudoers.d"
NEW="$APP/app.new"; rm -rf "$NEW"; mkdir -p "$NEW"
cp -a "$SRC"/app/. "$NEW"/
rm -rf "$NEW/.data" "$NEW/node_modules"
OLD_PKG="$(sha256sum "$APP/app/package.json" 2>/dev/null | cut -d' ' -f1 || true)"
[ -d "$APP/app/node_modules" ] && mv "$APP/app/node_modules" "$NEW/node_modules"
rm -rf "$APP/app.old"; [ -d "$APP/app" ] && mv "$APP/app" "$APP/app.old"
mv "$NEW" "$APP/app"
cp -a "$SRC"/system/scripts/. "$APP/scripts/"
cp -a "$SRC"/system/tap/alsaloop-levels.patch "$APP/tap/"
chmod +x "$APP"/scripts/*.sh
sys chown -R auroralyte:auroralyte "$APP/app"

NEW_PKG="$(sha256sum "$APP/app/package.json" | cut -d' ' -f1)"
if [ "$OLD_PKG" != "$NEW_PKG" ] || [ ! -d "$APP/app/node_modules" ]; then
  echo "==> Installing fonts and libraries (the list changed; needs internet)"
  ( cd "$APP/app" && sys sudo -u auroralyte env HOME=/tmp npm install --omit=dev --no-audit --no-fund && sys sudo -u auroralyte node scripts/prune-fonts.js ) \
    || echo "WARNING: could not install the new fonts and libraries; the old ones keep working."
fi

echo "==> Services, sudo rules, device rules"
install -m 644 "$SRC"/system/*.service "$R/etc/systemd/system/"
install -m 644 "$SRC"/system/auroralyte-aloop-options.conf "$R/etc/modprobe.d/auroralyte-aloop.conf"
install -m 644 "$SRC"/system/99-backlight.rules "$R/etc/udev/rules.d/99-backlight.rules"
install -m 644 "$SRC"/system/90-auroralyte-nomouse.rules "$R/etc/udev/rules.d/90-auroralyte-nomouse.rules"
sys udevadm control --reload-rules || true
TMPS="$(mktemp)"; cp "$SRC"/system/auroralyte-sudoers "$TMPS"
[ -n "$R" ] || visudo -cf "$TMPS"
install -m 440 "$TMPS" "$R/etc/sudoers.d/auroralyte"; rm -f "$TMPS"

echo "==> Invisible cursor theme and hardening"
bash "$SRC"/system/scripts/setup-cursor.sh "$SRC"/system "$R"
NO_BOOT_EDITS="$OTA" bash "$SRC"/system/scripts/harden.sh "$SRC"/system "$R"
sys sysctl --system >/dev/null 2>&1 || true

if [ "$OTA" = 0 ]; then
  build_if_needed() {   # name, wanted-stamp, script, installed-binary, packages to install first
    local name="$1" want="$2" script="$3" bin="$4" pkgs="$5"
    if [ "$REBUILD" = 1 ] || [ ! -x "$R$bin" ] || [ "$(cat "$STAMPS/$name" 2>/dev/null || true)" != "$want" ]; then
      if ! power_ok && [ "${FORCE:-0}" != 1 ]; then
        echo "==> SKIPPING the $name build: the Pi has reported under-voltage. Compiling now could corrupt the SD card."
        echo "    Use the official power supply (27 W for the Pi 5), then run this update again (or set FORCE=1)."; return 0
      fi
      echo "==> Building $name (this is heavy: keep the Pi powered and wait for it to finish)"
      [ -z "$pkgs" ] || sys apt-get install -y --no-install-recommends $pkgs
      sys nice -n 19 ionice -c3 "$script" || echo "WARNING: $name could not be built. Everything else was updated."
    else
      echo "==> $name is already installed and up to date, not rebuilding"
    fi
  }
  build_if_needed airplay "$(sha256sum < "$APP/scripts/build-airplay.sh" | cut -d' ' -f1)" "$APP/scripts/build-airplay.sh" /usr/local/bin/shairport-sync ""
  build_if_needed tap "$(cat "$APP/scripts/build-tap.sh" "$APP/tap/alsaloop-levels.patch" | sha256sum | cut -d' ' -f1)" "$APP/scripts/build-tap.sh" /usr/local/bin/auroralyte-alsaloop "build-essential libasound2-dev patch curl"
else
  echo "==> Over-the-air update: no compiling or package installs (AirPlay and the meter tap are left as they are)"
fi

echo "==> Restarting"
sys systemctl daemon-reload
sys systemctl restart auroralyte-app.service
sleep 2
sys systemctl restart auroralyte-kiosk.service
rm -rf "$APP/app.old"
echo
echo "Done."
[ "$OTA" = 1 ] || echo "If the boot settings changed, restart the Pi once (Settings > System > Restart)."
