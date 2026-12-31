#!/bin/bash

# Makes the archive that relay/setup.sh fetches: the relay with the finished page for the phones, of the commit that is checked out.
#   MIRRORIAL_SIGNING_KEY=<file of make_key.js> scripts/release/build_relay.sh   -> dist/mirrorial-relay.tar.gz and its .sig
# The same commit gives the same archive every time. scripts/release/github.sh puts both on GitHub.
set -euo pipefail

PROJECT_ROOT=$(cd "$(dirname "$0")/../.." && pwd)
ARCHIVE="$PROJECT_ROOT/dist/mirrorial-relay.tar.gz"
TOP=mirrorial-relay

stop() { echo "❌ $*" >&2; exit 1; }
[[ -z $(git -C "$PROJECT_ROOT" status --porcelain) ]] || stop "There are changes without a commit. Commit them first or put them aside."
[[ ${MIRRORIAL_SIGNING_KEY:-} ]] || stop "MIRRORIAL_SIGNING_KEY has to name the file with the key, see scripts/release/make_key.js."
# The packages of others that build the page do not hear where the key is, and none of them runs a script while it is installed.
KEY_FILE=$MIRRORIAL_SIGNING_KEY
unset MIRRORIAL_SIGNING_KEY

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
# A checkout of its own, so that nothing of this folder gets in. The page takes some files from the backend.
git -C "$PROJECT_ROOT" archive HEAD -- LICENSE relay remote_ui backend/package.json backend/src ':!relay/test' | tar -x -C "$WORK"
echo "📦 The page for the phones"
(cd "$WORK/remote_ui" && npm ci --ignore-scripts --no-audit --no-fund && npm run build:phone)

cp "$WORK/LICENSE" "$WORK/relay/"
node -p 'JSON.parse(fs.readFileSync(process.argv[1])).version' "$WORK/backend/package.json" > "$WORK/relay/version"
git -C "$PROJECT_ROOT" rev-parse --short=12 HEAD > "$WORK/relay/commit"
mv "$WORK/relay" "$WORK/$TOP"

mkdir -p "$PROJECT_ROOT/dist"
rm -f "$ARCHIVE" "$ARCHIVE.sig"
tar -C "$WORK" --sort=name --mtime="@$(git -C "$PROJECT_ROOT" show -s --format=%ct HEAD)" --owner=0 --group=0 --numeric-owner --mode='u=rwX,go=rX' --format=ustar -cf - "$TOP" | gzip -9 -n > "$ARCHIVE.part"
mv "$ARCHIVE.part" "$ARCHIVE"
MIRRORIAL_SIGNING_KEY=$KEY_FILE node "$PROJECT_ROOT/scripts/release/relay_archive.js" sign "$ARCHIVE"
FOUND=$(node "$PROJECT_ROOT/scripts/release/relay_archive.js" check "$ARCHIVE")
echo "✅ $ARCHIVE ($(du -h "$ARCHIVE" | cut -f1)): $FOUND"
