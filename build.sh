#!/usr/bin/env bash
# Builds a flashable Auroralyte image with the official Raspberry Pi pi-gen tool.
# Needs: Linux (x86-64 or arm64), Docker, git. Takes roughly 30-90 minutes.
set -euo pipefail
cd "$(dirname "$0")"

PIGEN_DIR="${PIGEN_DIR:-pi-gen}"
# Branch must be a 64-bit Bookworm build. Check https://github.com/RPi-Distro/pi-gen if this changes.
PIGEN_BRANCH="${PIGEN_BRANCH:-bookworm-arm64}"

if [ ! -d "$PIGEN_DIR" ]; then
  git clone --depth 1 --branch "$PIGEN_BRANCH" https://github.com/RPi-Distro/pi-gen.git "$PIGEN_DIR"
fi

# Only export our final image (not the intermediate stage2 image)
rm -f "$PIGEN_DIR/stage2/EXPORT_IMAGE" "$PIGEN_DIR/stage2/EXPORT_NOOBS"

# Copy our stage + app + system files into pi-gen
rm -rf "$PIGEN_DIR/stage-auroralyte"
cp -r stage-auroralyte "$PIGEN_DIR/stage-auroralyte"
mkdir -p "$PIGEN_DIR/stage-auroralyte/01-app/files"
cp -r app "$PIGEN_DIR/stage-auroralyte/01-app/files/app"
rm -rf "$PIGEN_DIR/stage-auroralyte/01-app/files/app/node_modules"
cp -r system "$PIGEN_DIR/stage-auroralyte/01-app/files/system"
cp config "$PIGEN_DIR/config"

# Git on Windows does not keep the executable bit, so set it here (pi-gen skips non-executable stage scripts)
chmod +x "$PIGEN_DIR"/stage-auroralyte/prerun.sh "$PIGEN_DIR"/stage-auroralyte/*/*-run.sh "$PIGEN_DIR"/stage-auroralyte/01-app/files/system/scripts/*.sh

cd "$PIGEN_DIR"
./build-docker.sh
echo
echo "Done. Image is in: $(pwd)/deploy/"
ls -lh deploy/ || true
