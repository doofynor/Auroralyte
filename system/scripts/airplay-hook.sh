#!/bin/bash
# Called by Shairport Sync when an AirPlay session starts or ends. Frees the DAC for AirPlay, then gives it back to Roon.
case "${1:-}" in
  begin) sudo -n /usr/bin/systemctl stop roonbridge.service 2>/dev/null; sleep 0.5 ;;
  end)   sudo -n /usr/bin/systemctl start roonbridge.service 2>/dev/null ;;
esac
exit 0
