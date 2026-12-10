#!/bin/bash
# OPTIONAL kernel-level boot splash (Plymouth + your logo). Not part of the default image: it changes the boot
# process, so enable it only on a Pi you can recover. To undo it, restore boot/cmdline.txt.auroralyte-backup.
# Usage: sudo bash enable-splash.sh <system folder>      Safe to run more than once.
# Usage: setup-splash.sh <system dir with splash/> [rootfs]      rootfs defaults to /
set -euo pipefail
SYS="${1:?path to the system folder}"; ROOT="${2:-}"
[ -n "$ROOT" ] || apt-get install -y plymouth
install -d "$ROOT/usr/share/plymouth/themes/auroralyte" "$ROOT/etc/plymouth"
install -m 644 "$SYS"/splash/auroralyte.plymouth "$SYS"/splash/auroralyte.script "$SYS"/splash/logo.png "$ROOT/usr/share/plymouth/themes/auroralyte/"
install -m 644 "$SYS"/splash/plymouthd.conf "$ROOT/etc/plymouth/plymouthd.conf"
install -d "$ROOT/etc/systemd/system/plymouth-quit.service.d"
install -m 644 "$SYS"/plymouth-quit-retain.conf "$ROOT/etc/systemd/system/plymouth-quit.service.d/retain-splash.conf"
CMD="$ROOT/boot/firmware/cmdline.txt"; CFG="$ROOT/boot/firmware/config.txt"
if [ -f "$CMD" ]; then
  [ -f "$CMD.auroralyte-backup" ] || cp "$CMD" "$CMD.auroralyte-backup"
  for opt in quiet splash plymouth.ignore-serial-consoles logo.nologo vt.global_cursor_default=0 loglevel=3; do
    grep -qw -- "$opt" "$CMD" || sed -i "1s/\$/ $opt/" "$CMD"
  done
fi
if [ -f "$CFG" ] && ! grep -q '^disable_splash=1' "$CFG"; then
  printf '\n# Auroralyte: hide the firmware rainbow splash\ndisable_splash=1\n' >> "$CFG"
fi
echo "splash installed"
