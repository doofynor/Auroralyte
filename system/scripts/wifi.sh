#!/bin/bash
# Wi-Fi helper for the Auroralyte app (runs as root through sudo). Uses NetworkManager (nmcli).
#   wifi.sh status | scan | connect <ssid>   (password on the first line of stdin, empty for open networks)
#   wifi.sh forget <ssid> | country <CC>
set -uo pipefail
cmd="${1:-}"; ssid="${2:-}"
case "$cmd" in
  status)
    nmcli -t -f DEVICE,TYPE,STATE,CONNECTION dev
    echo "IP:$(hostname -I 2>/dev/null | awk '{print $1}')"
    echo "COUNTRY:$(command -v iw >/dev/null 2>&1 && iw reg get 2>/dev/null | awk '/^country/{print substr($2,1,2); exit}')"
    echo "BLOCKED:$(rfkill list wifi 2>/dev/null | grep -qi 'soft blocked: yes' && echo yes || echo no)"
    ;;
  scan)
    cc="$ssid"                                    # optional: country code from the app
    command -v rfkill >/dev/null 2>&1 && rfkill unblock wifi 2>/dev/null || true
    nmcli radio wifi on 2>/dev/null || true
    regdom() { command -v iw >/dev/null 2>&1 && iw reg get 2>/dev/null | awk '/^country/{print substr($2,1,2); exit}'; }
    if { [ -z "$(regdom)" ] || [ "$(regdom)" = "00" ]; } && [[ "$cc" =~ ^[A-Z]{2}$ ]]; then
      raspi-config nonint do_wifi_country "$cc" 2>/dev/null || true
      rfkill unblock wifi 2>/dev/null || true
      sleep 2
    fi
    nmcli dev wifi rescan 2>/dev/null || true
    out=""
    for i in 1 2 3 4 5 6 7 8; do
      out="$(nmcli -t -f IN-USE,SSID,SIGNAL,SECURITY dev wifi list 2>/dev/null)"
      [ -n "$out" ] && break
      sleep 1
    done
    if [ -z "$out" ]; then
      if ! nmcli -t -f DEVICE,TYPE dev 2>/dev/null | grep -q ':wifi'; then echo "No Wi-Fi adapter found by NetworkManager" >&2; exit 3; fi
      if rfkill list wifi 2>/dev/null | grep -qi 'blocked: yes'; then echo "Wi-Fi is blocked. Choose your country and scan again" >&2; exit 4; fi
      if [ -z "$(regdom)" ] || [ "$(regdom)" = "00" ]; then echo "Wi-Fi country is not set. Choose your country and scan again" >&2; exit 4; fi
      echo "No networks found. Is the Wi-Fi antenna connected and in range?" >&2; exit 5
    fi
    echo "$out"
    ;;
  connect)
    [ -n "$ssid" ] && [ "${#ssid}" -le 32 ] || { echo "bad ssid" >&2; exit 2; }
    IFS= read -r psk || psk=""
    if [ -n "$psk" ]; then nmcli dev wifi connect "$ssid" password "$psk"; else nmcli dev wifi connect "$ssid"; fi
    ;;
  forget)
    [ -n "$ssid" ] || exit 2
    nmcli connection delete id "$ssid"
    ;;
  country)
    [[ "$ssid" =~ ^[A-Z]{2}$ ]] || { echo "bad country code" >&2; exit 2; }
    raspi-config nonint do_wifi_country "$ssid"
    rfkill unblock wifi 2>/dev/null || true
    ;;
  conns)
    nmcli -t -f NAME,TYPE,DEVICE connection show --active
    ;;
  ip-show)
    [ -n "$ssid" ] || exit 2
    nmcli -t -f ipv4.method,ipv4.addresses,ipv4.gateway,ipv4.dns connection show "$ssid"
    [ -n "${3:-}" ] && nmcli -t -f IP4.ADDRESS,IP4.GATEWAY,IP4.DNS device show "$3" || true
    ;;
  ip-set)
    name="$ssid"; addr="${3:-}"; gw="${4:-}"; dns="${5:-}"
    octet() { [[ "$1" =~ ^[0-9]{1,3}$ ]] && [ "$1" -le 255 ]; }
    ipv4() { local IFS=.; local -a o=($1); [ "${#o[@]}" -eq 4 ] || return 1; local x; for x in "${o[@]}"; do octet "$x" || return 1; done; }
    nmcli -g NAME connection show | grep -Fxq -- "$name" || { echo "unknown connection" >&2; exit 2; }
    [[ "$addr" =~ ^([0-9.]+)/([0-9]{1,2})$ ]] || { echo "bad address" >&2; exit 2; }
    a_ip="${BASH_REMATCH[1]}"; a_pfx="${BASH_REMATCH[2]}"     # copy first: the helper functions below reuse BASH_REMATCH
    ipv4 "$a_ip" && [ "$a_pfx" -ge 1 ] && [ "$a_pfx" -le 32 ] || { echo "bad address" >&2; exit 2; }
    ipv4 "$gw" || { echo "bad gateway" >&2; exit 2; }
    if [ -n "$dns" ]; then for d in ${dns//,/ }; do ipv4 "$d" || { echo "bad dns" >&2; exit 2; }; done; fi
    nmcli connection modify "$name" ipv4.method manual ipv4.addresses "$addr" ipv4.gateway "$gw" ipv4.dns "${dns//,/ }"
    nmcli connection up "$name"
    ;;
  ip-auto)
    name="$ssid"
    nmcli -g NAME connection show | grep -Fxq -- "$name" || { echo "unknown connection" >&2; exit 2; }
    nmcli connection modify "$name" ipv4.method auto ipv4.addresses "" ipv4.gateway "" ipv4.dns ""
    nmcli connection up "$name"
    ;;
  *) echo "usage: wifi.sh status|scan|connect|forget|country|conns|ip-show|ip-set|ip-auto" >&2; exit 1 ;;
esac
