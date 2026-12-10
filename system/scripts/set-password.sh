#!/bin/bash
# Sets the password of the "auroralyte" user. The new password is read from the first line of stdin
# (never from the command line, where other users could see it).
set -euo pipefail
IFS= read -r pw || pw=""
[ "${#pw}" -ge 8 ] && [ "${#pw}" -le 64 ] || { echo "The password must be 8 to 64 characters." >&2; exit 2; }
printf 'auroralyte:%s\n' "$pw" | chpasswd
echo ok
