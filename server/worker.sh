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
# Keep the engine warm across releases. If startup fails, use the original
# complete clamscan path, never a reduced or skipped security check.
if clamd --config-file=/app/clamd.conf && clamdscan --config-file=/app/clamd.conf --ping=60:1; then
  export MAGMA_CLAMD_CONFIG=/app/clamd.conf
  echo "MAGMA: persistent antivirus engine ready"
else
  echo "MAGMA: daemon unavailable, using full clamscan"
fi
(
  while sleep 43200; do
    freshclam --config-file=/tmp/freshclam.conf || true
  done
) &
exec python scanner.py
