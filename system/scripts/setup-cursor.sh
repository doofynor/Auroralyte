#!/bin/bash
# Installs an invisible mouse-cursor theme called "blank". Usage: setup-cursor.sh <system folder> [rootfs]
set -euo pipefail
SYS="${1:?path to the system folder}"; ROOT="${2:-}"
# The compositor (Cage/wlroots) and Chromium both load the theme called "default" and ignore XCURSOR_THEME,
# so the invisible cursors are installed under that name in a folder that comes FIRST in XCURSOR_PATH.
for DIR in "$ROOT/usr/share/auroralyte/icons/default" "$ROOT/usr/share/icons/blank"; do
install -d "$DIR/cursors"
install -m 644 "$SYS/cursor/left_ptr" "$DIR/cursors/left_ptr"
printf '[Icon Theme]\nName=%s\nComment=Invisible cursor for the Auroralyte touchscreen\n' "$(basename "$DIR")" > "$DIR/index.theme"
for n in default arrow top_left_arrow pointer hand hand1 hand2 pointing_hand text xterm ibeam watch wait progress left_ptr_watch \
         crosshair cross grab grabbing openhand closedhand move fleur all-scroll not-allowed forbidden crossed_circle help question_arrow \
         context-menu copy alias cell vertical-text no-drop sb_h_double_arrow sb_v_double_arrow col-resize row-resize \
         e-resize w-resize n-resize s-resize ne-resize nw-resize se-resize sw-resize ew-resize ns-resize nesw-resize nwse-resize \
         size_hor size_ver size_all zoom-in zoom-out; do
  ln -sf left_ptr "$DIR/cursors/$n"
done
done
# Also make every other installed theme invisible (the compositor's lookup of "default" proved unreliable on the Pi)
install -d "$ROOT/etc/apt/apt.conf.d"
install -m 644 "$SYS/apt-hide-cursors.conf" "$ROOT/etc/apt/apt.conf.d/99auroralyte-cursors"
bash "$SYS/scripts/hide-cursors.sh" "$ROOT"
echo "invisible cursor theme installed"
