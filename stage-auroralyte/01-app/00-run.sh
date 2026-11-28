#!/bin/bash -e
install -d -m 755 "${ROOTFS_DIR}/opt/auroralyte"
cp -a files/app "${ROOTFS_DIR}/opt/auroralyte/app"
cp -a files/system/scripts "${ROOTFS_DIR}/opt/auroralyte/scripts"
install -m 644 files/system/*.service "${ROOTFS_DIR}/etc/systemd/system/"
install -m 440 files/system/auroralyte-sudoers "${ROOTFS_DIR}/etc/sudoers.d/auroralyte"
install -m 644 files/system/99-backlight.rules "${ROOTFS_DIR}/etc/udev/rules.d/99-backlight.rules"

on_chroot <<'CHROOT'
chmod +x /opt/auroralyte/scripts/*.sh
install -d -o auroralyte -g auroralyte /var/lib/auroralyte /var/lib/auroralyte/backgrounds
cd /opt/auroralyte/app
npm install --omit=dev --no-audit --no-fund
chown -R auroralyte:auroralyte /opt/auroralyte/app
systemctl enable auroralyte-app.service auroralyte-kiosk.service auroralyte-firstboot.service avahi-daemon.service
systemctl set-default graphical.target
systemctl disable getty@tty1.service || true
CHROOT
