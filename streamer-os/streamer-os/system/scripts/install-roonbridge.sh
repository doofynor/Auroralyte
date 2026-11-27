#!/bin/bash
# Downloads Roon Bridge (ARMv8 / 64-bit) from Roon Labs. Runs once on first boot.
set -euo pipefail
URL="${ROONBRIDGE_URL:-https://download.roonlabs.net/builds/RoonBridge_linuxarmv8.tar.bz2}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
curl -fL --retry 3 -o "$TMP/rb.tar.bz2" "$URL"
rm -rf /opt/RoonBridge.new && mkdir -p /opt/RoonBridge.new
tar -xjf "$TMP/rb.tar.bz2" -C /opt/RoonBridge.new --strip-components=1
rm -rf /opt/RoonBridge && mv /opt/RoonBridge.new /opt/RoonBridge
mkdir -p /var/roon
systemctl daemon-reload
systemctl start roonbridge.service || true
