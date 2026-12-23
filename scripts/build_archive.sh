#!/bin/bash

# Builds what the mirror shows, from the commit that is checked out: the settings page, the live picture in it and the display.
#   scripts/build_archive.sh [arm64|x64]   -> dist/mirrorial-<commit>-<arch>.tar.gz
# For a PC, or for GitHub (.github/workflows/archive.yml). The mirror builds nothing, scripts/update.sh takes the archive there.
set -euo pipefail

PROJECT_ROOT=$(cd "$(dirname "$0")/.." && pwd)
ARCH=${1:-arm64}
COMMIT=$(git -C "$PROJECT_ROOT" rev-parse --short=12 HEAD)
ARCHIVE="$PROJECT_ROOT/dist/mirrorial-$COMMIT-$ARCH.tar.gz"

[[ -z $(git -C "$PROJECT_ROOT" status --porcelain) ]] || echo "⚠️ The archive is made of $COMMIT. Your changes without a commit are not in it."

# A checkout of its own, so that all three parts are really of this commit.
WORK=$(mktemp -d)
trap 'cd "$PROJECT_ROOT" && git worktree remove --force "$WORK/source"; rm -rf "$WORK"' EXIT
git -C "$PROJECT_ROOT" worktree add --quiet --detach "$WORK/source" HEAD
export FLUTTER_SDK_PATH=${FLUTTER_SDK_PATH:-$PROJECT_ROOT/.local/flutter}
FLUTTER="$WORK/source/scripts/flutterw.sh"
TREE="$WORK/tree"
mkdir -p "$TREE/remote_ui" "$TREE/display_app" "$PROJECT_ROOT/dist"

echo "📦 Settings page"
cd "$WORK/source/remote_ui"
npm ci --no-audit --no-fund
npm run build

echo "🖼️ Live picture"
"$WORK/source/scripts/build_preview.sh"
mv dist "$TREE/remote_ui/dist"

echo "🪞 Display for $ARCH"
cd "$WORK/source/display_app"
FLUTTER_LINUX=true "$FLUTTER" pub run flutterpi_tool build --arch="$ARCH" --release --no-tree-shake-icons
mv build/flutter-pi/*/ "$TREE/display_app/bundle"
rm -f "$TREE/display_app/bundle/flutter-pi" "$TREE/display_app/bundle/.last_build_id" # the service starts its own flutter-pi
for file in app.so libflutter_engine.so icudtl.dat FontManifest.json; do
  [[ -s "$TREE/display_app/bundle/$file" ]] || { echo "❌ The display was built without $file." >&2; exit 1; }
done

for part in remote_ui/dist display_app/bundle; do
  printf '{ "commit": "%s", "arch": "%s" }\n' "$COMMIT" "$ARCH" > "$TREE/$part/version.json"
done
tar -C "$TREE" --owner=0 --group=0 -czf "$ARCHIVE.part" remote_ui display_app
mv "$ARCHIVE.part" "$ARCHIVE"
echo "✅ $ARCHIVE ($(du -h "$ARCHIVE" | cut -f1))"
