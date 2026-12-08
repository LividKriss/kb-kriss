#!/bin/bash
# Refreshes the Desk between Desk builds (kb/desk/desk.md rule 7; docs/desk-build-run.md): no model, no
# tokens. Run by launchd every 20 minutes (install_desk_refresh.sh). Skips at night and at weekends, when
# no Desk file exists, and while another refresh is still running.
set -u
DIR="$(cd "$(dirname "$0")" && pwd -P)"
APP="$HOME/Library/Application Support/kb-kriss"
LOCK="$APP/desk-refresh.lock"
ts() { date '+%Y-%m-%d %H:%M'; }
dow=$(date +%u); hour=$(date +%H)
if [ "${1:-}" != "--force" ]; then
  if [ "$dow" -gt 5 ] || [ "$hour" -lt 7 ] || [ "$hour" -ge 20 ]; then exit 0; fi
fi
[ -f "$APP/cache/brief/brief.json" ] || { echo "$(ts) SKIP no Desk file"; exit 0; }
if ! mkdir "$LOCK" 2>/dev/null; then
  # a lock older than 15 minutes is left over from a crash
  if [ -n "$(find "$LOCK" -maxdepth 0 -mmin +15 2>/dev/null)" ]; then rmdir "$LOCK"; mkdir "$LOCK"; else echo "$(ts) SKIP still running"; exit 0; fi
fi
trap 'rmdir "$LOCK" 2>/dev/null' EXIT
out=$("$DIR/bp" refresh 2>&1); rc=$?
echo "$(ts) rc=$rc $(echo "$out" | grep '^refresh:' | head -1)"
[ $rc -eq 0 ] || echo "$out" | tail -5
exit $rc
