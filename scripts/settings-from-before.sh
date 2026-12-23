#!/bin/bash

# Puts back the settings from before the new admin, for a mirror that goes back to the version from before.
#   scripts/settings-from-before.sh [--yes]   --yes does not ask
# The backend kept them in before-admin/ when it carried them over (backend/src/settings/migrate.js). Run this as the user of the mirror,
# while the new version is still there. When it is cut off, run it again.
set -euo pipefail

PROJECT_ROOT=$(cd "$(dirname "$0")/.." && pwd)
CONFIG=${MIRRORIAL_CONFIG_PATH:-$PROJECT_ROOT/config.json}
DATA=${MIRRORIAL_DATA_DIR:-$HOME/.config/mirrorial}
BEFORE="$DATA/before-admin"
SERVICE=mirror-backend.service
# config.json is the first. With it a new backend that starts too early sees that somebody goes back, and carries over again.
FILES=(config.json household.json calendar-sources.json cache/calendar-events.json secrets.json)

place_of() { # name in before-admin/
  if [[ $1 == config.json ]]; then echo "$CONFIG"; else echo "$DATA/$1"; fi
}

if [[ ! -f "$BEFORE/config.json" ]]; then
  echo "There are no settings from before in $BEFORE. Nothing was changed." >&2
  exit 1
fi
if [[ ! -f "$CONFIG" ]]; then
  echo "There is no $CONFIG. Say with MIRRORIAL_CONFIG_PATH where the settings are. Nothing was changed." >&2
  exit 1
fi

echo "This puts back the settings as they were on $(date -r "$BEFORE/config.json" '+%Y-%m-%d %H:%M')."
echo "Everything that was changed since then is lost: settings, keys, calendars and answers to the brief."
if [[ ${1:-} != --yes ]]; then
  read -r -p "Go back? Type yes: " answer || true
  if [[ ${answer:-} != yes ]]; then
    echo "Nothing was changed."
    exit 1
  fi
fi

# A backend that runs would write its settings over the old ones.
if systemctl cat "$SERVICE" > /dev/null 2>&1; then
  sudo systemctl stop "$SERVICE"
fi
if (exec 3<> "/dev/tcp/127.0.0.1/${PORT:-3000}") 2> /dev/null; then
  echo "A backend still runs here on port ${PORT:-3000}. Stop it and run this again. The settings were not changed." >&2
  exit 1
fi

# All copies first, so that the change itself only takes a moment.
for name in "${FILES[@]}"; do
  if [[ -f "$BEFORE/$name" ]]; then cp -p "$BEFORE/$name" "$(place_of "$name").before"; fi
done
sync
for name in "${FILES[@]}"; do
  target=$(place_of "$name")
  if [[ -f "$target.before" ]]; then mv -f "$target.before" "$target"; else rm -f "$target"; fi
done
sync
mv "$BEFORE" "$BEFORE-$(date -u '+%Y-%m-%dT%H-%M-%S')"

echo "The settings from before are back."
echo "Now put the version from before back and start it. The new version would carry the settings over again."
