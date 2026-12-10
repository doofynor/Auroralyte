#!/bin/bash
# Usage: ssh-control.sh status|on|off      (run as root through sudo)
set -euo pipefail
case "${1:-}" in
  status) if systemctl is-enabled --quiet ssh 2>/dev/null; then echo on; else echo off; fi ;;
  on)  systemctl enable --now ssh ;;
  off) systemctl disable --now ssh ;;
  *) echo "usage: ssh-control.sh status|on|off" >&2; exit 1 ;;
esac
