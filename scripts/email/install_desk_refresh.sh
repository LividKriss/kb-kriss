#!/bin/bash
# Installs (or reinstalls) the launchd job that refreshes the Desk every 20 minutes while the Mac is awake
# (scripts/email/desk_refresh.sh; weekdays 07-20 only). Run once on Kriss's MacBook Air (the Mac with the
# Gmail token). Remove with: launchctl bootout gui/$(id -u)/no.livid.kb-kriss-desk-refresh
set -eu
LABEL=no.livid.kb-kriss-desk-refresh
REPO="$(cd "$(dirname "$0")/../.." && pwd -P)"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/kb-kriss-desk-refresh.log"
mkdir -p "$(dirname "$PLIST")" "$(dirname "$LOG")"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$REPO/scripts/email/desk_refresh.sh</string></array>
  <key>EnvironmentVariables</key>
  <dict><key>HOME</key><string>$HOME</string></dict>
  <key>StartInterval</key><integer>1200</integer>
  <key>RunAtLoad</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PL
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Installed $LABEL (every 20 min, weekdays 07-20, runs now). Log: $LOG"
