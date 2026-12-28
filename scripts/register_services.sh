#!/bin/bash

# Registers the services of the mirror: the backend, the display, and the updater that the settings page starts.
#   scripts/register_services.sh [--no-restart]
# They start the version behind the link `current` in ~/.local/share/mirrorial. The first time it leads to this folder. Later it stays
# where it is, so this can be run again on a mirror that has taken an update. The settings stay in config.json of this folder.
set -euo pipefail

# Detect absolute path of the project root
PROJECT_ROOT=${PROJECT_ROOT_OVERRIDE:-$(cd "$(dirname "$0")/.." && pwd)}
# Detect the actual user who invoked sudo (if applicable)
ACTUAL_USER=${SERVICE_USER:-${SUDO_USER:-$(whoami)}}
# Detect node path
NODE_PATH=$(command -v node || true)
USER_HOME=$(getent passwd "$ACTUAL_USER" | cut -d: -f6)

if [ -z "$USER_HOME" ]; then
    echo "❌ Error: Could not resolve the home directory for $ACTUAL_USER."
    exit 1
fi

if [ -z "$NODE_PATH" ]; then
    echo "❌ Error: 'node' not found in PATH."
    exit 1
fi

if ! command -v systemctl >/dev/null 2>&1; then
    echo "❌ Error: systemd is required to register Mirrorial services."
    exit 1
fi

APPS=${MIRRORIAL_APPS_DIR:-$USER_HOME/.local/share/mirrorial}
LINKS="$PROJECT_ROOT/scripts/lib/links.sh"
# shellcheck source=lib/links.sh
source "$LINKS"

if [[ $(readlink -f "$PROJECT_ROOT") == "$(readlink -m "$APPS")"/* ]]; then
    echo "❌ Error: This is a version from an update, and the next one deletes it. Run the script in the folder with your config.json."
    exit 1
fi

# A link of root could not be changed by the updater.
link_as_owner() { # name, folder
  if [[ $(id -un) == "$ACTUAL_USER" ]]; then
    set_link "$@"
  else
    sudo -u "$ACTUAL_USER" -- env APPS="$APPS" bash -c 'source "$1"; set_link "$2" "$3"' _ "$LINKS" "$@"
  fi
}

echo "🔧 Registering services for user: $ACTUAL_USER"
echo "📂 Project root: $PROJECT_ROOT"
echo "📦 Node path: $NODE_PATH"

# 1. The version that the services start. Before the services, or a power cut in between would leave them without one.
if [[ -z $(folder_behind current) ]]; then
  link_as_owner current "$PROJECT_ROOT"
fi
echo "🔗 The mirror runs what is in: $(folder_behind current)"

# 2. Register Backend Service
echo "📝 Creating mirror-backend.service..."
sudo tee /etc/systemd/system/mirror-backend.service > /dev/null <<EOF
[Unit]
Description=Mirrorial Backend Service
After=network.target

[Service]
ExecStart="$NODE_PATH" "$APPS/current/backend/index.js"
WorkingDirectory=$PROJECT_ROOT
Restart=always
User=$ACTUAL_USER
Environment="HOME=$USER_HOME"
Environment=NODE_ENV=production
Environment=PORT=3000
Environment="MIRRORIAL_CONFIG_PATH=$PROJECT_ROOT/config.json"
Environment="MIRRORIAL_APPS_DIR=$APPS"

[Install]
WantedBy=multi-user.target
EOF

# 3. Register Display Service
echo "📝 Creating mirror-display.service..."
sudo tee /etc/systemd/system/mirror-display.service > /dev/null <<EOF
[Unit]
Description=Mirrorial Flutter Display
After=mirror-backend.service

[Service]
ExecStart=/opt/flutter-pi/flutter-pi --release "$APPS/current/display_app/bundle"
Restart=always
User=$ACTUAL_USER
WorkingDirectory=$PROJECT_ROOT
Environment="HOME=$USER_HOME"
Environment=DISPLAY=:0

[Install]
WantedBy=multi-user.target
EOF

# 4. Register the updater. The backend starts it, and so does the next boot when a power cut has ended it in the middle.
echo "📝 Creating mirror-update.service..."
sudo tee /etc/systemd/system/mirror-update.service > /dev/null <<EOF
[Unit]
Description=Mirrorial Update
After=mirror-backend.service mirror-display.service
# One of them is enough: somebody wants a version, or a change is not finished.
ConditionPathExists=|$APPS/wanted.json
ConditionPathExists=|$APPS/unfinished
StartLimitIntervalSec=0

[Service]
Type=oneshot
ExecStart="$NODE_PATH" "$APPS/updater/backend/updater.js"
Restart=on-failure
RestartSec=30
Nice=10
# When the memory is short, it goes last. Without it nobody brings the mirror back.
OOMScoreAdjust=-500
User=$ACTUAL_USER
Environment="HOME=$USER_HOME"
Environment=NODE_ENV=production
Environment=PORT=3000
Environment="MIRRORIAL_CONFIG_PATH=$PROJECT_ROOT/config.json"
Environment="MIRRORIAL_APPS_DIR=$APPS"

[Install]
WantedBy=multi-user.target
EOF

# 5. Enable and Start
echo "🔄 Reloading systemd..."
sudo systemctl daemon-reload
sudo systemctl enable mirror-backend.service
sudo systemctl enable mirror-display.service
sudo systemctl enable mirror-update.service

# The page offers updates from here on, so this comes last.
if [[ -z $(folder_behind updater) ]]; then
  link_as_owner updater "$(folder_behind current)"
fi

if [[ ${1:-} == --no-restart ]]; then
  echo "✅ Services registered."
  exit 0
fi
sudo systemctl restart mirror-backend.service
sudo systemctl restart mirror-display.service

echo "✅ Services registered and started!"
