#!/bin/bash

# Brings the mirror to the version of the code that is checked out here, for example after `git pull`.
#   scripts/update.sh [PATH or URL]   of the archive with the settings page and the display, see scripts/install_archive.sh
# The mirror builds neither of them itself. Until the restart at the end it goes on as before, whatever fails.
# On a mirror that has a version from the settings page, this folder is the one that runs from then on.
set -euo pipefail

PROJECT_ROOT=$(cd "$(dirname "$0")/.." && pwd)
BACKEND="$PROJECT_ROOT/backend"
PACKAGES="$PROJECT_ROOT/dist/new-packages"
APPS=${MIRRORIAL_APPS_DIR:-$HOME/.local/share/mirrorial}
# shellcheck source=lib/links.sh
source "$PROJECT_ROOT/scripts/lib/links.sh"

is_registered() { systemctl cat "$1" > /dev/null 2>&1; } # unit

restart() { # unit
  if is_registered "$1"; then
    echo "🔄 Restarting $1"
    sudo systemctl restart "$1"
  else
    echo "ℹ️ $1 is not registered here. Start it yourself."
  fi
}

backend_answers() {
  for _ in {1..90}; do
    if curl --fail --silent --max-time 5 --output /dev/null "http://127.0.0.1:${PORT:-3000}/"; then return 0; fi
    sleep 1
  done
  return 1
}

# The lock goes with this process, also when it is killed.
exec 9< "$PROJECT_ROOT/scripts"
flock --nonblock 9 || { echo "❌ An update is running already." >&2; exit 1; }
if [[ -e "$APPS/wanted.json" || -e "$APPS/unfinished" || $(systemctl show mirror-update.service --property=ActiveState --value 2> /dev/null) == activating ]]; then
  echo "❌ The update from the settings page is not finished. Wait until the page says that it is over." >&2
  exit 1
fi

rm -rf "$PACKAGES"
if [[ "$BACKEND/package-lock.json" -nt "$BACKEND/node_modules/.package-lock.json" ]]; then
  echo "📦 Packages of the backend"
  mkdir -p "$PACKAGES"
  cp "$BACKEND/package.json" "$BACKEND/package-lock.json" "$PACKAGES/"
  (cd "$PACKAGES" && npm ci --omit=dev --no-audit --no-fund)
fi

echo "🔎 Settings"
# The new version may need a package that is only among the new ones.
NODE_PATH="$PACKAGES/node_modules" node "$BACKEND/src/settings/migrate.js" --check || { echo "   Nothing was changed." >&2; exit 1; }

"$PROJECT_ROOT/scripts/install_archive.sh" "$@"

if [[ -d "$PACKAGES/node_modules" ]]; then
  sync
  # A mirror without power in the middle of it has the old ones or the new ones. To delete takes seconds, so that comes last.
  if [[ -e "$BACKEND/node_modules" ]]; then mv "$BACKEND/node_modules" "$PACKAGES/old"; fi
  mv "$PACKAGES/node_modules" "$BACKEND/node_modules"
fi
rm -rf "$PACKAGES"

OTHER=
if is_registered mirror-backend.service; then
  OTHER=$(folder_behind current)
  if [[ $OTHER == "$(readlink -f "$PROJECT_ROOT")" ]]; then OTHER=; fi
  set_link current "$PROJECT_ROOT"
  # A mirror from before version 2.3 has services that start this folder without the link.
  if ! systemctl cat mirror-backend.service | grep --quiet --fixed-strings "$APPS/current/backend/index.js"; then
    bash "$PROJECT_ROOT/scripts/register_services.sh" --no-restart
  fi
fi
restart mirror-backend.service
if is_registered mirror-backend.service && ! backend_answers; then
  echo "❌ The backend does not answer. The display was not restarted and goes on with what it has. The last lines of the log:" >&2
  sudo journalctl --unit mirror-backend.service --lines 20 --no-pager >&2 || true
  if [[ $OTHER ]]; then
    echo "↩️ Back to the version in $OTHER" >&2
    set_link current "$OTHER"
    restart mirror-backend.service >&2
  fi
  exit 1
fi
restart mirror-display.service

# This version runs, so the updater of the settings page can work with it. The page offers no way back to what was here before.
if is_registered mirror-backend.service; then
  set_link updater "$PROJECT_ROOT"
  rm -f "${APPS:?}/before"
fi

echo "✅ The mirror is up to date."
