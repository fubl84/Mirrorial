#!/bin/bash

# Makes the package of an update: a whole Mirrorial of the commit that is checked out, ready to run. The mirror builds and fetches nothing.
#   scripts/release/build_package.sh [arm64|x64]   -> dist/mirrorial-<version>-<arch>.tar.gz
# The settings page and the display come from the archive of scripts/build_archive.sh. When it is not in dist/ yet, it is built first.
set -euo pipefail

PROJECT_ROOT=$(cd "$(dirname "$0")/../.." && pwd)
ARCH=${1:-arm64}
COMMIT=$(git -C "$PROJECT_ROOT" rev-parse --short=12 HEAD)
ARCHIVE="$PROJECT_ROOT/dist/mirrorial-$COMMIT-$ARCH.tar.gz"
# Only sign.js needs it. The packages of others that are installed here do not hear where the key is.
unset MIRRORIAL_SIGNING_KEY

KEYS=$(git -C "$PROJECT_ROOT" show HEAD:backend/src/updates/trust.js | node -p 'const file = {}; new Function("module", fs.readFileSync(0, "utf8"))(file); file.exports.KEYS.length')
if [[ $KEYS == 0 ]]; then
  echo "❌ A mirror with this package would never take another update, because KEYS in backend/src/updates/trust.js is empty in $COMMIT: make a key with scripts/release/make_key.js, put the public one into KEYS and commit that." >&2
  exit 1
fi
[[ -z $(git -C "$PROJECT_ROOT" status --porcelain) ]] || echo "⚠️ The package is made of $COMMIT. Your changes without a commit are not in it."
[[ -f $ARCHIVE ]] || "$PROJECT_ROOT/scripts/build_archive.sh" "$ARCH"

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
git -C "$PROJECT_ROOT" archive HEAD -- backend scripts configs CHANGELOG.md CHANGELOG.de.md LICENSE \
  ':!backend/test' ':!backend/scripts' ':!scripts/test' ':!scripts/release' | tar -x -C "$WORK"
VERSION=$(node -p 'JSON.parse(fs.readFileSync(process.argv[1])).version' "$WORK/backend/package.json")
NAME="mirrorial-$VERSION"

echo "📦 Packages of the backend"
(cd "$WORK/backend" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
# Such a file would be for this computer and not for the mirror.
[[ -z $(find "$WORK/backend/node_modules" -name '*.node' -print -quit) ]] || { echo "❌ A package of the backend is made for one kind of computer only." >&2; exit 1; }

tar -xzf "$ARCHIVE" -C "$WORK"
[[ $(node -p 'JSON.parse(fs.readFileSync(process.argv[1])).commit' "$WORK/remote_ui/dist/version.json") == "$COMMIT" ]] || { echo "❌ $ARCHIVE is of another commit." >&2; exit 1; }
SETTINGS=$(node -p 'require(process.argv[1]).VERSION' "$WORK/backend/src/settings/migrate.js")
printf '{ "version": "%s", "commit": "%s", "arch": "%s", "settings": %s }\n' "$VERSION" "$COMMIT" "$ARCH" "$SETTINGS" > "$WORK/version.json"

PACKAGE="$PROJECT_ROOT/dist/$NAME-$ARCH.tar.gz"
# S leaves the links of the packages as they are.
tar -C "$WORK" --owner=0 --group=0 --transform "s,^\.,$NAME,S" -czf "$PACKAGE.part" .
mv "$PACKAGE.part" "$PACKAGE"
echo "✅ $PACKAGE ($(du -h "$PACKAGE" | cut -f1))"
