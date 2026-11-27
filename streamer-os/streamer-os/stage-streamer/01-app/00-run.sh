#!/bin/bash -e
install -d -m 755 "${ROOTFS_DIR}/opt/streamer"
cp -a files/app "${ROOTFS_DIR}/opt/streamer/app"
cp -a files/system/scripts "${ROOTFS_DIR}/opt/streamer/scripts"
install -m 644 files/system/*.service "${ROOTFS_DIR}/etc/systemd/system/"
install -m 440 files/system/streamer-sudoers "${ROOTFS_DIR}/etc/sudoers.d/streamer"
install -m 644 files/system/99-backlight.rules "${ROOTFS_DIR}/etc/udev/rules.d/99-backlight.rules"

on_chroot <<'CHROOT'
chmod +x /opt/streamer/scripts/*.sh
install -d -o streamer -g streamer /var/lib/streamer /var/lib/streamer/backgrounds
cd /opt/streamer/app
npm install --omit=dev --no-audit --no-fund
chown -R streamer:streamer /opt/streamer/app
systemctl enable streamer-app.service streamer-kiosk.service streamer-firstboot.service avahi-daemon.service
systemctl set-default graphical.target
systemctl disable getty@tty1.service || true
CHROOT
