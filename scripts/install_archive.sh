#!/bin/bash

# Puts the settings page and the display out of an archive of scripts/build_archive.sh into their places.
#   scripts/install_archive.sh [PATH or URL]   of the .tar.gz, or of the .zip that GitHub puts around it
# The package of an update (scripts/release/build_package.sh) works too: it has the same two parts in a folder of its own.
# Without one it takes dist/mirrorial-<commit>-<arch>.tar.gz. An archive that is broken or of another version changes nothing.
# It restarts nothing: that is for scripts/update.sh.
set -euo pipefail

PROJECT_ROOT=$(cd "$(dirname "$0")/.." && pwd)
SOURCE=${1:-}
COMMIT=$(git -C "$PROJECT_ROOT" rev-parse --short=12 HEAD)
case $(uname -m) in
  aarch64 | arm64) ARCH=arm64 ;;
  x86_64 | amd64) ARCH=x64 ;;
  *) ARCH=$(uname -m) ;;
esac
# On the same disk as their places, so that they get there in one step.
NEW="$PROJECT_ROOT/dist/new"
OLD="$PROJECT_ROOT/dist/old"

stop() {
  echo "❌ $*" >&2
  echo "   The settings page and the display stay as they are." >&2
  exit 1
}

version_of() { # the folder of a part
  node -e 'const { commit, arch } = JSON.parse(fs.readFileSync(process.argv[1])); console.log(commit, arch)' "$1/version.json" 2> /dev/null || echo "none"
}

put_in_place() { # the folder of a part
  mkdir -p "$(dirname "$OLD/$1")"
  if [[ -e "$PROJECT_ROOT/$1" ]]; then mv "$PROJECT_ROOT/$1" "$OLD/$1"; fi
  mv "$NEW/$1" "$PROJECT_ROOT/$1"
}

if [[ -z $SOURCE ]]; then
  SOURCE="$PROJECT_ROOT/dist/mirrorial-$COMMIT-$ARCH.tar.gz"
  if [[ ! -f $SOURCE ]]; then
    if [[ "$(version_of "$PROJECT_ROOT/remote_ui/dist") $(version_of "$PROJECT_ROOT/display_app/bundle")" == "$COMMIT $ARCH $COMMIT $ARCH" ]]; then
      echo "ℹ️ The settings page and the display are of $COMMIT already."
      exit 0
    fi
    stop "There is no archive for this version. Build it on a PC with scripts/build_archive.sh $ARCH and copy it to $SOURCE"
  fi
fi

trap 'rm -rf "$NEW"' EXIT
rm -rf "$NEW" "$OLD"
mkdir -p "$NEW"

if [[ $SOURCE =~ ^https?:// ]]; then
  echo "⬇️ $SOURCE"
  curl --location --fail --silent --show-error --output "$NEW/download" "$SOURCE" || stop "The archive could not be downloaded."
  SOURCE="$NEW/download"
fi
[[ -f $SOURCE ]] || stop "There is no file $SOURCE"
if unzip -tqq "$SOURCE" > /dev/null 2>&1; then
  unzip -p "$SOURCE" '*.tar.gz' > "$NEW/unzipped"
  SOURCE="$NEW/unzipped"
fi
tar -xzf "$SOURCE" -C "$NEW" || stop "The archive is broken or not whole, or the disk is full."

for package in "$NEW"/mirrorial-*/; do
  if [[ -d $package ]]; then mv "$package/remote_ui" "$package/display_app" "$NEW/" || stop "The archive is not whole."; fi
done

for part in remote_ui/dist display_app/bundle; do
  version=$(version_of "$NEW/$part")
  [[ $version == "$COMMIT $ARCH" ]] || stop "The archive is of another version: $part is of $version, the code here is of $COMMIT $ARCH."
done
[[ -s "$NEW/remote_ui/dist/index.html" && -s "$NEW/display_app/bundle/app.so" ]] || stop "The archive is not whole."

sync # otherwise a mirror that loses its power in the next half minute can have the new files, but empty
put_in_place remote_ui/dist
put_in_place display_app/bundle
rm -rf "$OLD"
echo "✅ The settings page and the display are of $COMMIT."
