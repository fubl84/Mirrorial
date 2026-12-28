#!/bin/bash

# Registers the services of the mirror: the backend, the display, and the updater that the settings page starts.
#   scripts/register_services.sh [--no-restart]
#   scripts/register_services.sh --check          only says whether it would write over something that a person has changed
# They start the version behind the link `current` in ~/.local/share/mirrorial. The first time it leads to this folder. Later it stays
# where it is, so this can be run again on a mirror that has taken an update. The settings stay in config.json of this folder.
set -euo pipefail

# Detect absolute path of the project root
PROJECT_ROOT=${PROJECT_ROOT_OVERRIDE:-$(cd "$(dirname "$0")/.." && pwd)}
# Detect the actual user who invoked sudo (if applicable)
ACTUAL_USER=${SERVICE_USER:-${SUDO_USER:-$(whoami)}}
# Detect node path
NODE_PATH=$(command -v node || true)
UNITS=${UNITS_OVERRIDE:-/etc/systemd/system}
ALL=(mirror-backend mirror-display mirror-update)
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

text_of() { # unit, project root, node
  case $1 in
    mirror-backend) cat <<EOF
[Unit]
Description=Mirrorial Backend Service
After=network.target

[Service]
ExecStart="$3" "$APPS/current/backend/index.js"
WorkingDirectory=$2
Restart=always
User=$ACTUAL_USER
Environment="HOME=$USER_HOME"
Environment=NODE_ENV=production
Environment=PORT=3000
Environment="MIRRORIAL_CONFIG_PATH=$2/config.json"
Environment="MIRRORIAL_APPS_DIR=$APPS"

[Install]
WantedBy=multi-user.target
EOF
      ;;
    mirror-display) cat <<EOF
[Unit]
Description=Mirrorial Flutter Display
After=mirror-backend.service

[Service]
ExecStart=/opt/flutter-pi/flutter-pi --release "$APPS/current/display_app/bundle"
Restart=always
User=$ACTUAL_USER
WorkingDirectory=$2
Environment="HOME=$USER_HOME"
Environment=DISPLAY=:0

[Install]
WantedBy=multi-user.target
EOF
      ;;
    # The backend starts it, and so does the next boot when a power cut has ended it in the middle.
    mirror-update) cat <<EOF
[Unit]
Description=Mirrorial Update
After=mirror-backend.service mirror-display.service
# One of them is enough: somebody wants a version, or a change is not finished.
ConditionPathExists=|$APPS/wanted.json
ConditionPathExists=|$APPS/unfinished
StartLimitIntervalSec=0

[Service]
Type=oneshot
ExecStart="$3" "$APPS/updater/backend/updater.js"
Restart=on-failure
RestartSec=30
Nice=10
# When the memory is short, it goes last. Without it nobody brings the mirror back.
OOMScoreAdjust=-500
User=$ACTUAL_USER
Environment="HOME=$USER_HOME"
Environment=NODE_ENV=production
Environment=PORT=3000
Environment="MIRRORIAL_CONFIG_PATH=$2/config.json"
Environment="MIRRORIAL_APPS_DIR=$APPS"

[Install]
WantedBy=multi-user.target
EOF
      ;;
  esac
}
# The other lines that this script has written since version 2.0. A line that changes above goes here.
old_text_of() { # unit, project root, node
  echo "Environment=HOME=$USER_HOME"
  case $1 in
    mirror-backend) echo "ExecStart=$3 $2/backend/index.js"; echo "WorkingDirectory=$2/backend" ;;
    mirror-display) echo "ExecStart=/opt/flutter-pi/flutter-pi --release $2/display_app/bundle" ;;
  esac
}

# What a person has written into the files of the services would be gone. `systemctl edit` keeps it in a file of its own, and a line
# that is there already does not count.
ALL_SPACES_AROUND='s/^[[:space:]]+|[[:space:]]+$//g'
NODE_ANYWHERE='s|^(ExecStart="?)/[^" ]*/node("? )|\1NODE\2|' # another version of Node.js can lie somewhere else
IS_NAME='^(Environment=["'\'']?[A-Za-z_][A-Za-z0-9_]*=|[A-Za-z]+=)'
read_lines() { # files. Some may not be there, and some may only be for root
  local file
  for file in "$@"; do
    if [[ -f $file ]]; then { cat "$file" 2> /dev/null || sudo cat "$file"; } | sed -E "$ALL_SPACES_AROUND"; fi
  done
}
#   -> the lines, without the values, because they can be keys
lines_of_a_person() { # unit
  local file="$UNITS/$1.service" root line general name number=0 is_rest=
  local -A ours=()
  # This folder can have been another one when they were written. The file of the updater does not say which.
  root=$(read_lines "$file" "$UNITS/mirror-backend.service" | sed -n 's/^WorkingDirectory=//p')
  root=${root%%$'\n'*}
  root=${root:-$PROJECT_ROOT}
  while IFS= read -r line; do
    if [[ $line ]]; then ours[$line]=1; fi
  done < <(
    for root in "$root" "${root%/backend}"; do text_of "$1" "$root" NODE; old_text_of "$1" "$root" NODE; done
    read_lines "$UNITS/$1.service.d/"*.conf
  )
  while IFS= read -r line; do
    number=$((number + 1))
    general=$(sed -E "$NODE_ANYWHERE" <<< "$line")
    if [[ $line && $line != [#\;]* && ! ${ours[$line]:-} && ! ${ours[$general]:-} ]]; then
      name=…
      if [[ ! $is_rest && $line =~ $IS_NAME ]]; then name=${BASH_REMATCH[1]}…; fi
      echo "   $file, line $number: $name"
    fi
    if [[ $line == *\\ ]]; then is_rest=1; else is_rest=; fi # it goes on in the next line
  done < <(read_lines "$file")
}
check_units() {
  local unit found all=
  for unit in "${ALL[@]}"; do
    found=$(lines_of_a_person "$unit")
    if [[ $found ]]; then all+="$found"$'\n'"      sudo systemctl edit $unit"$'\n'; fi
  done
  [[ $all ]] || return 0
  {
    echo "❌ Somebody has changed the services of the mirror by hand, and this script would write over these lines:"
    printf '%s' "$all"
    echo "   Nothing was changed. Copy each line into the file that the command below it opens, under a line with [Service]. A line with"
    echo "   ExecStart needs an empty \"ExecStart=\" before it. What is in there stays with every update. Then run this again."
  } >&2
  return 1
}
check_units
if [[ ${1:-} == --check ]]; then exit 0; fi

echo "🔧 Registering services for user: $ACTUAL_USER"
echo "📂 Project root: $PROJECT_ROOT"
echo "📦 Node path: $NODE_PATH"

# 1. The version that the services start. Before the services, or a power cut in between would leave them without one.
if [[ -z $(folder_behind current) ]]; then
  link_as_owner current "$PROJECT_ROOT"
fi
echo "🔗 The mirror runs what is in: $(folder_behind current)"

# 2. The services. Each file gets its name when all of them are on the card, so a power cut leaves no half of one.
for unit in "${ALL[@]}"; do
  echo "📝 Creating $unit.service..."
  text_of "$unit" "$PROJECT_ROOT" "$NODE_PATH" | sudo tee "$UNITS/$unit.service.new" > /dev/null
done
sync
for unit in "${ALL[@]}"; do sudo mv -T "$UNITS/$unit.service.new" "$UNITS/$unit.service"; done
sync

# 3. Enable and Start
echo "🔄 Reloading systemd..."
sudo systemctl daemon-reload
sudo systemctl enable mirror-backend.service
sudo systemctl enable mirror-display.service
sudo systemctl enable mirror-update.service

if [[ $(systemctl show mirror-backend --property=EnvironmentFiles --value 2> /dev/null) ]]; then
  echo "ℹ️ The backend takes variables from an EnvironmentFile. The updater cannot see them, so the page offers no updates. Write them as"
  echo "   Environment= lines with: sudo systemctl edit mirror-backend"
fi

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
