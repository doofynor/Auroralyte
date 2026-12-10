#!/bin/bash
# Writes an Auroralyte image (.img.xz or .img) to the NVMe drive from a Pi that is booted from the SD card.
# Usage: sudo bash flash-nvme.sh /path/to/auroralyte-xxxx.img.xz
# It refuses to write to the drive the Pi is running from, and asks you to type ERASE first.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo"; exit 1; }
IMG="${1:?usage: flash-nvme.sh <image.img.xz|image.img>}"; DEV="${NVME_DEV:-/dev/nvme0n1}"
[ -f "$IMG" ] || { echo "Image not found: $IMG"; exit 1; }
{ [ -b "$DEV" ] || [ -n "${TEST_ALLOW_FILE:-}" ]; } || { echo "No NVMe drive at $DEV. Check the connection, then run enable-nvme-boot.sh (add --third-party-hat for a non-official M.2 board)."; exit 1; }
ROOT_SRC="$(findmnt -no SOURCE / 2>/dev/null || true)"
case "$ROOT_SRC" in "$DEV"*) echo "Refusing: the Pi is running from $DEV right now."; exit 1 ;; esac
case "$IMG" in *.xz) echo "==> Checking the archive"; xz -t "$IMG" ;; esac
echo; [ -b "$DEV" ] && lsblk -o NAME,SIZE,MODEL,MOUNTPOINT "$DEV"
echo; echo "Everything on $DEV will be erased."
read -r -p "Type ERASE to continue: " ANSWER
[ "$ANSWER" = "ERASE" ] || { echo "Cancelled."; exit 1; }
[ -b "$DEV" ] && { umount "$DEV"?* 2>/dev/null || true; }
echo "==> Writing (a few minutes)"
case "$IMG" in *.xz) xzcat "$IMG" ;; *) cat "$IMG" ;; esac | dd of="$DEV" bs=4M conv=fsync status=progress
sync; [ -b "$DEV" ] && partprobe "$DEV" 2>/dev/null || true
echo; echo "Done. Shut down (sudo poweroff), remove the SD card, and power on to boot from the NVMe."
echo "Keeping a flashed SD card in the Pi is fine: it is only used if the NVMe cannot boot."
