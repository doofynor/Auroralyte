#!/bin/bash
# Prepares a Raspberry Pi 5 to boot from an NVMe SSD (or USB SSD): updates the bootloader and sets the boot order
# to NVMe first, then the SD card, then USB. Because the SD card stays second, a Pi with an empty or failed NVMe
# still boots from the SD card. Run on the Pi:   sudo bash enable-nvme-boot.sh [--third-party-hat]
# Use --third-party-hat if your M.2 board is NOT the official Raspberry Pi M.2 HAT+.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo"; exit 1; }
HAT3=0; [ "${1:-}" = "--third-party-hat" ] && HAT3=1
MODEL="${PI_MODEL_FILE:-/proc/device-tree/model}"
tr -d '\0' < "$MODEL" | grep -q "Raspberry Pi 5" || { echo "This script is for the Raspberry Pi 5."; exit 1; }
command -v rpi-eeprom-config >/dev/null || apt-get install -y rpi-eeprom

echo "==> Updating the bootloader (takes effect after the next reboot)"
rpi-eeprom-update -a || true

echo "==> Setting the boot order: NVMe, then SD card, then USB"
TMP="$(mktemp)"; trap 'rm -f "$TMP"' EXIT
rpi-eeprom-config > "$TMP"
setkv() { if grep -q "^$1=" "$TMP"; then sed -i "s/^$1=.*/$1=$2/" "$TMP"; else echo "$1=$2" >> "$TMP"; fi; }
setkv BOOT_ORDER 0xf416
[ "$HAT3" = 1 ] && setkv PCIE_PROBE 1
rpi-eeprom-config --apply "$TMP"

if [ "$HAT3" = 1 ]; then
  CFG="${CONFIG_TXT:-/boot/firmware/config.txt}"
  if [ -f "$CFG" ] && ! grep -q '^dtparam=pciex1$' "$CFG"; then
    printf '\n# Auroralyte: enable the PCIe port for an NVMe drive (third-party M.2 board)\ndtparam=pciex1\n' >> "$CFG"
    echo "    added dtparam=pciex1 to config.txt"
  fi
fi
echo
echo "Done. Restart the Pi now: sudo reboot"
echo "After the restart, with the NVMe attached, 'lsblk' should list nvme0n1."
echo "(Gen 3 speed is deliberately NOT enabled: it is not certified for the Pi 5 and can be unstable.)"
