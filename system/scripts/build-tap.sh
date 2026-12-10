#!/bin/bash
# Builds "auroralyte-alsaloop": alsa-utils' alsaloop plus a small patch that also reports audio levels.
# Needs: gcc, libasound2-dev, patch, curl. Installs to /usr/local/bin. Run as root.
set -euo pipefail
VER=1.2.8
PATCH="${1:-/opt/auroralyte/tap/alsaloop-levels.patch}"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
curl -fsSL "https://github.com/alsa-project/alsa-utils/archive/refs/tags/v${VER}.tar.gz" | tar -xz -C "$WORK"
cd "$WORK/alsa-utils-${VER}"
patch -p1 < "$PATCH"
cd alsaloop
touch aconfig.h          # alsaloop's optional features (libsamplerate) stay off
gcc -O2 -Wall -I. -I.. -o auroralyte-alsaloop alsaloop.c control.c pcmjob.c -lasound -lm -lpthread
install -m 755 auroralyte-alsaloop /usr/local/bin/auroralyte-alsaloop
mkdir -p /opt/auroralyte/.stamps && cat "$0" "$PATCH" | sha256sum | cut -d" " -f1 > /opt/auroralyte/.stamps/tap
echo "installed /usr/local/bin/auroralyte-alsaloop"
