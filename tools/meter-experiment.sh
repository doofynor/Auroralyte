#!/bin/bash
# Level-meter experiment for an existing Pi (Roon Bridge, Pi OS / DietPi / similar).
# Question it answers: can Roon Bridge play into an ALSA loopback card while we read the signal for meters?
#
#   ./meter-experiment.sh setup      load the loopback card (nothing else is changed)
#   ./meter-experiment.sh watch      print live levels from the loopback capture side (20 s)
#   ./meter-experiment.sh forward N  forward loopback audio to DAC card N so you can hear it (see 'aplay -l')
#   ./meter-experiment.sh teardown   unload the loopback card
#
# Steps: run setup, then in Roon > Settings > Audio pick the "Loopback" device under this Pi and play music
# to it, then run watch. If bars move, the meter tap works. Reversible: teardown, and re-select your DAC in Roon.
set -euo pipefail
case "${1:-}" in
  setup)
    sudo modprobe snd-aloop index=10 pcm_substreams=1
    echo "Loopback loaded. Cards:"; cat /proc/asound/cards
    echo; echo "Now open Roon > Settings > Audio, find this Pi, and enable the Loopback device."
    ;;
  watch)
    echo "Reading hw Loopback,1,0 for 20 s. Play music to the Loopback device in Roon..."
    timeout 20 arecord -q -D plughw:Loopback,1,0 -f S16_LE -c 2 -r 48000 -t raw | python3 -c '
import sys, array, math
while True:
    b = sys.stdin.buffer.read(4096)
    if len(b) < 4096: break
    a = array.array("h"); a.frombytes(b)
    l = max(abs(x) for x in a[0::2]) / 32768; r = max(abs(x) for x in a[1::2]) / 32768
    bar = lambda v: "#" * int(max(0, (20 * math.log10(max(v, 1e-6)) + 50) / 50) * 40)
    print("L %-40s R %-40s" % (bar(l), bar(r)))
'
    ;;
  forward)
    CARD="${2:?DAC card number, from: aplay -l}"
    echo "Forwarding Loopback -> hw:$CARD,0 (Ctrl+C to stop). Experimental: adds a hop, not bit-perfect guaranteed."
    exec alsaloop -C hw:Loopback,1,0 -P "hw:$CARD,0" -t 50000
    ;;
  teardown)
    sudo modprobe -r snd-aloop && echo "Loopback unloaded."
    ;;
  *) sed -n '2,13p' "$0"; exit 1 ;;
esac
