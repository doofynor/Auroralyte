#!/bin/bash
# Builds NQPTP (timing) and Shairport Sync with AirPlay 2 support from source, following the project's own build guide.
# Installs to /usr/local. Run as root. Takes 10-20 minutes on a Pi (longer inside the image build).
set -euo pipefail
SP_VER="${SP_VER:-5.6.3}"
NQ_VER="${NQ_VER:-1.2.9}"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
export DEBIAN_FRONTEND=noninteractive

apt-get install -y --no-install-recommends build-essential git autoconf automake libtool \
  libpopt-dev libconfig-dev libasound2-dev avahi-daemon libavahi-client-dev libssl-dev libsoxr-dev \
  libplist-dev libsodium-dev uuid-dev libgcrypt20-dev xxd libplist-utils \
  libavutil-dev libavcodec-dev libavformat-dev

cd "$WORK"
git clone --depth 1 --branch "$NQ_VER" https://github.com/mikebrady/nqptp.git
( cd nqptp && autoreconf -fi && ./configure --with-systemd-startup && make -j2 && make install )

git clone --depth 1 --branch "$SP_VER" https://github.com/mikebrady/shairport-sync.git
( cd shairport-sync && autoreconf -fi \
  && ./configure --sysconfdir=/etc --with-alsa --with-soxr --with-avahi --with-ssl=openssl --with-systemd-startup --with-airplay-2 \
  && make -j2 && make install )

# We run Shairport Sync from our own unit (as the "auroralyte" user, with our config); keep the stock unit off.
systemctl disable shairport-sync.service >/dev/null 2>&1 || true
systemctl enable nqptp.service >/dev/null 2>&1 || true
mkdir -p /opt/auroralyte/.stamps && sha256sum < "$0" | cut -d" " -f1 > /opt/auroralyte/.stamps/airplay
echo "AirPlay 2 installed: $(/usr/local/bin/shairport-sync -V 2>/dev/null || echo 'shairport-sync')"
