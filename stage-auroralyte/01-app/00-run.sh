#!/bin/bash -e
install -d -m 755 "${ROOTFS_DIR}/opt/auroralyte"
cp -a files/app "${ROOTFS_DIR}/opt/auroralyte/app"
cp -a files/system/scripts "${ROOTFS_DIR}/opt/auroralyte/scripts"
install -m 644 files/system/*.service "${ROOTFS_DIR}/etc/systemd/system/"
install -m 440 files/system/auroralyte-sudoers "${ROOTFS_DIR}/etc/sudoers.d/auroralyte"
install -d -m 755 "${ROOTFS_DIR}/opt/auroralyte/tap"
install -m 644 files/system/tap/alsaloop-levels.patch "${ROOTFS_DIR}/opt/auroralyte/tap/"
install -m 644 files/system/auroralyte-aloop-options.conf "${ROOTFS_DIR}/etc/modprobe.d/auroralyte-aloop.conf"
bash files/system/scripts/enable-splash.sh files/system "${ROOTFS_DIR}"
bash files/system/scripts/setup-cursor.sh files/system "${ROOTFS_DIR}"
bash files/system/scripts/harden.sh files/system "${ROOTFS_DIR}"
install -m 644 files/system/90-auroralyte-nomouse.rules "${ROOTFS_DIR}/etc/udev/rules.d/90-auroralyte-nomouse.rules"
install -m 644 files/system/99-backlight.rules "${ROOTFS_DIR}/etc/udev/rules.d/99-backlight.rules"

on_chroot <<'CHROOT'
chmod +x /opt/auroralyte/scripts/*.sh
install -d -o auroralyte -g auroralyte /var/lib/auroralyte /var/lib/auroralyte/backgrounds
cd /opt/auroralyte/app
npm install --omit=dev --no-audit --no-fund
node scripts/prune-fonts.js
chown -R auroralyte:auroralyte /opt/auroralyte/app
visudo -cf /etc/sudoers.d/auroralyte
(plymouth-set-default-theme auroralyte && update-initramfs -u -k all) || echo 'WARNING: could not rebuild the initramfs with the boot logo'
/opt/auroralyte/scripts/build-airplay.sh || echo 'WARNING: AirPlay 2 could not be built; the image works without it'
/opt/auroralyte/scripts/build-tap.sh || echo 'WARNING: the meter tap could not be built; the meters will be unavailable'
systemctl enable auroralyte-app.service auroralyte-tap.service auroralyte-kiosk.service auroralyte-firstboot.service avahi-daemon.service
systemctl set-default graphical.target
systemctl disable getty@tty1.service || true
CHROOT
