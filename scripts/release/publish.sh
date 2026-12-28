#!/bin/bash

# Puts a release on the update server, after one more look at all of it. From then on every mirror offers it.
#   MIRRORIAL_UPDATES_TARGET=user@host:/path/to/mirrorial scripts/release/publish.sh [--dry-run]
# It takes what build_package.sh and sign.js have put into dist/. --dry-run checks everything and uploads nothing.
set -euo pipefail

PROJECT_ROOT=$(cd "$(dirname "$0")/../.." && pwd)
DIST="$PROJECT_ROOT/dist"
CHECK="$PROJECT_ROOT/scripts/release/check.js"
DRY_RUN=
if [[ ${1:-} == --dry-run ]]; then DRY_RUN=1; fi

stop() { echo "❌ $*" >&2; exit 1; }
# An upload key that is locked to this one folder with rrsync takes neither --chmod nor --mkpath. So everything is laid out here first.
upload() { # what, and where to on the server
  if [[ $DRY_RUN ]]; then echo "   would run: rsync --recursive --perms --times $*"; else rsync --recursive --perms --times "$@"; fi
}

TARGET=${MIRRORIAL_UPDATES_TARGET:-}
TARGET=${TARGET%/}
[[ $TARGET ]] || stop "MIRRORIAL_UPDATES_TARGET has to say where the folder of the updates is, for example user@host:/srv/updates/mirrorial"

VERSION=$(node -p 'JSON.parse(fs.readFileSync(process.argv[1])).version' "$PROJECT_ROOT/backend/package.json")
FOUND=$(node "$CHECK" "$DIST" "$VERSION") || exit 1
read -r _ COMMIT NAMES <<< "$FOUND"
[[ $(git -C "$PROJECT_ROOT" rev-parse --quiet --verify --short=12 "v$VERSION^{commit}") == "$COMMIT" ]] || stop "The packages are of $COMMIT, and the tag v$VERSION is not there. Set it first."
echo "🔎 $VERSION of $COMMIT is signed and whole: $NAMES"

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
read -ra FILES <<< "$NAMES"
mkdir "$WORK/$VERSION"
cp "${FILES[@]/#/$DIST/}" "$WORK/$VERSION/"
cp "$DIST/latest.json" "$WORK/"
chmod -R u=rwX,go=rX "$WORK"
# The packages first. A mirror that asks in between still gets the offer of before.
upload "$WORK/$VERSION" "$TARGET/"
upload "$WORK/latest.json" "$TARGET/"
if [[ $DRY_RUN ]]; then echo "ℹ️ Nothing was uploaded."; exit 0; fi

echo "🔎 The same from the outside, as a mirror gets it"
SERVER=$(node -p 'require(process.argv[1]).SERVER' "$PROJECT_ROOT/backend/src/updates/trust.js")
BACK="$WORK/back"
for name in latest.json "${FILES[@]/#/$VERSION/}"; do
  curl --fail --silent --show-error --create-dirs --output "$BACK/$name" "$SERVER$name" || stop "$SERVER$name cannot be read. Look at the server."
done
cmp --silent "$DIST/latest.json" "$BACK/latest.json" || stop "The server still gives another latest.json."
node "$CHECK" "$BACK" "$VERSION" > /dev/null || stop "What the server gives is not what was uploaded."
echo "✅ $VERSION is out."
