#!/bin/bash
# Turns a Raspberry Pi OS Lite install into a locked-down, self-healing appliance.
# Usage: harden.sh <system folder> [rootfs]      (rootfs empty = the running system). Safe to run repeatedly.
set -euo pipefail
SYS="${1:?path to the system folder}"; ROOT="${2:-}"
NO_BOOT_EDITS="${NO_BOOT_EDITS:-0}"   # 1 = do not touch cmdline.txt / config.txt (over-the-air updates)
sc() { if [ -n "$ROOT" ]; then systemctl --root="$ROOT" "$@"; else systemctl "$@"; fi; }
H="$SYS/hardening"

install -d "$ROOT/etc/sysctl.d" "$ROOT/etc/systemd/journald.conf.d" "$ROOT/etc/systemd/system.conf.d" \
           "$ROOT/etc/NetworkManager/conf.d" "$ROOT/etc/chromium/policies/managed" "$ROOT/etc/systemd/system"
install -m 644 "$H/90-auroralyte-sysctl.conf"   "$ROOT/etc/sysctl.d/90-auroralyte.conf"
install -m 644 "$H/90-auroralyte-journald.conf" "$ROOT/etc/systemd/journald.conf.d/90-auroralyte.conf"
# Earlier versions enabled a hardware watchdog and reboot-on-kernel-error; remove them if present
rm -f "$ROOT/etc/systemd/system.conf.d/90-auroralyte.conf"
install -m 644 "$H/90-auroralyte-wifi.conf"     "$ROOT/etc/NetworkManager/conf.d/90-auroralyte-wifi.conf"
install -m 644 "$H/chromium-policy.json"        "$ROOT/etc/chromium/policies/managed/auroralyte.json"
install -m 644 "$SYS/auroralyte-performance.service" "$ROOT/etc/systemd/system/auroralyte-performance.service"
sc disable auroralyte-performance.service >/dev/null 2>&1 || true   # fixed maximum CPU speed raises power draw; off by default

# No spare consoles: nobody can switch to a text login on the screen
for n in 2 3 4 5 6; do sc mask "getty@tty$n.service" >/dev/null 2>&1 || true; done
# Nothing this appliance doesn't need
for u in bluetooth.service hciuart.service triggerhappy.service ModemManager.service dphys-swapfile.service \
         apt-daily.timer apt-daily-upgrade.timer man-db.timer; do
  sc disable "$u" >/dev/null 2>&1 || true
done

# Kernel command line and firmware config
if [ "$NO_BOOT_EDITS" = 1 ]; then CMD=/nonexistent; CFG=/nonexistent; else CMD="$ROOT/boot/firmware/cmdline.txt"; CFG="$ROOT/boot/firmware/config.txt"; fi
if [ -f "$CMD" ]; then
  [ -f "$CMD.auroralyte-backup" ] || cp "$CMD" "$CMD.auroralyte-backup"
  for opt in usbcore.autosuspend=-1 fsck.repair=yes; do
    grep -qw -- "$opt" "$CMD" || sed -i "1s/\$/ $opt/" "$CMD"
  done
fi
if [ -f "$CFG" ]; then
  sed -i '/^# Auroralyte: hardware watchdog$/,/^dtparam=watchdog=on$/d' "$CFG"
  grep -q '^dtparam=audio=off'   "$CFG" || printf '\n# Auroralyte: no onboard analogue audio; the DAC is the only output\ndtparam=audio=off\n' >> "$CFG"
fi
# The touchscreen is DSI, so HDMI audio is unused: switch it off so Roon only sees the DAC (and the meter loopback when meters are on)
rm -f "$ROOT/etc/modules-load.d/auroralyte.conf"      # the loopback card is now loaded on demand, only while the meters are on
if [ -f "$CFG" ]; then
  [ -f "$CFG.auroralyte-backup" ] || cp "$CFG" "$CFG.auroralyte-backup"
  sed -E -i '/^dtoverlay=vc4-kms-v3d(-pi5)?(,.*)?$/{ /noaudio/! s/$/,noaudio/ }' "$CFG"
fi
echo "hardening applied"
