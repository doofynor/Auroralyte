#!/bin/bash
# Boot logo on/off. Usage: splash-control.sh status|on|off      (run as root through sudo)
# "on" hides the Linux boot text behind the Auroralyte logo; "off" shows the normal boot messages again.
set -euo pipefail
BOOT="${AURORALYTE_BOOT:-/boot/firmware}"; CMD="$BOOT/cmdline.txt"; CFG="$BOOT/config.txt"
THEME="${AURORALYTE_THEME_DIR:-/usr/share/plymouth/themes/auroralyte}"
OPTS="quiet splash plymouth.ignore-serial-consoles logo.nologo vt.global_cursor_default=0"
has() { grep -qw -- "$1" "$CMD"; }
case "${1:-}" in
  status)
    if [ ! -d "$THEME" ]; then echo missing; elif has splash; then echo on; else echo off; fi ;;
  on)
    [ -d "$THEME" ] || { echo "This image has no boot logo installed." >&2; exit 4; }
    [ -f "$CMD.auroralyte-backup" ] || cp "$CMD" "$CMD.auroralyte-backup"
    for o in $OPTS; do has "$o" || sed -i "1s/\$/ $o/" "$CMD"; done
    grep -q '^disable_splash=1' "$CFG" 2>/dev/null || printf '\n# Auroralyte: hide the firmware rainbow splash\ndisable_splash=1\n' >> "$CFG"
    echo on ;;
  off)
    [ -f "$CMD.auroralyte-backup" ] || cp "$CMD" "$CMD.auroralyte-backup"
    for o in $OPTS; do
      esc="$(printf '%s' "$o" | sed 's/[.]/\\./g')"
      while has "$o"; do sed -i -E "1s/(^| )$esc( |\$)/\2/; 1s/^ //" "$CMD"; done
    done
    sed -i 's/[[:space:]]*$//' "$CMD"
    echo off ;;
  *) echo "usage: splash-control.sh status|on|off" >&2; exit 1 ;;
esac
