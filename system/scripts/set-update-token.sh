#!/bin/bash
# Stores (or removes) the read-only GitHub access token used for over-the-air updates from a PRIVATE repository.
# Usage: set-update-token.sh set|clear      (token on the first line of stdin for "set"; run as root through sudo)
set -euo pipefail
F=/etc/auroralyte/update-token
case "${1:-}" in
  set)
    IFS= read -r tok || tok=""
    [[ "$tok" =~ ^[A-Za-z0-9_-]{20,255}$ ]] || { echo "That does not look like a GitHub access token." >&2; exit 2; }
    install -d -m 755 /etc/auroralyte
    umask 077; printf '%s\n' "$tok" > "$F.new"; chown root:auroralyte "$F.new"; chmod 640 "$F.new"; mv "$F.new" "$F"
    echo saved ;;
  clear) rm -f "$F"; echo cleared ;;
  *) echo "usage: set-update-token.sh set|clear" >&2; exit 1 ;;
esac
