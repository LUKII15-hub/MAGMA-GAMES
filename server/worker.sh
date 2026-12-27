#!/bin/sh
set -eu
cat >/tmp/freshclam.conf <<'CONF'
DatabaseDirectory /var/lib/clamav
DatabaseOwner magma
DatabaseMirror database.clamav.net
Checks 2
UpdateLogFile /tmp/freshclam.log
CONF
freshclam --config-file=/tmp/freshclam.conf || true
(
  while sleep 43200; do
    freshclam --config-file=/tmp/freshclam.conf || true
  done
) &
exec python scanner.py
