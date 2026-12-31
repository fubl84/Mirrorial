#!/bin/bash

# Makes the release on GitHub, with the archive of the relay. Every server that was set up with relay/setup.sh takes it from the LATEST
# release. So each release needs the archive: one without it leaves nothing to fetch.
#   scripts/release/github.sh            looks at everything and prints the command
#   scripts/release/github.sh --really   runs it
set -euo pipefail

PROJECT_ROOT=$(cd "$(dirname "$0")/../.." && pwd)
ARCHIVE="$PROJECT_ROOT/dist/mirrorial-relay.tar.gz"
stop() { echo "❌ $*" >&2; exit 1; }
[[ $# == 0 || $* == --really ]] || stop "There is only --really."

VERSION=$(node -p 'JSON.parse(fs.readFileSync(process.argv[1])).version' "$PROJECT_ROOT/backend/package.json")
[[ -f $ARCHIVE && -f $ARCHIVE.sig ]] || stop "$ARCHIVE or its .sig is missing. Make them with scripts/release/build_relay.sh."
FOUND=$(node "$PROJECT_ROOT/scripts/release/relay_archive.js" check "$ARCHIVE") || exit 1
read -r IN_IT COMMIT <<< "$FOUND"
[[ $IN_IT == "$VERSION" ]] || stop "The archive is of $IN_IT, and this is $VERSION."
[[ $(git -C "$PROJECT_ROOT" rev-parse --quiet --verify --short=12 "v$VERSION^{commit}") == "$COMMIT" ]] || stop "The archive is of $COMMIT, and the tag v$VERSION is not there or of another commit. Set it first."

NOTES="$PROJECT_ROOT/dist/release-notes.md"
awk -v version="$VERSION" '/^## / { is_it = $2 == version; next } is_it' "$PROJECT_ROOT/CHANGELOG.md" > "$NOTES"
[[ -s $NOTES ]] || stop "CHANGELOG.md does not say what is new in $VERSION."
# --verify-tag: the tag has to be on GitHub already, otherwise gh would make one from the main branch.
COMMAND=(gh release create "v$VERSION" "$ARCHIVE" "$ARCHIVE.sig" --repo fubl84/Mirrorial --verify-tag --latest --title "Mirrorial $VERSION" --notes-file "$NOTES")
echo "🔎 $VERSION of $COMMIT is signed and whole."
if [[ ${1:-} == --really ]]; then "${COMMAND[@]}"; else
  echo "ℹ️ Nothing was done. With --really this runs:"
  printf '%q ' "${COMMAND[@]}"
  echo
fi
