#!/bin/bash

# Builds the live picture of the settings page: the display app for the browser, in remote_ui/dist/preview/<commit>/.
# Run it after `npm run build` in remote_ui, which empties dist/. Without it the page shows boxes instead of the picture.
set -euo pipefail

PROJECT_ROOT=$(cd "$(dirname "$0")/.." && pwd)
FLUTTER="$PROJECT_ROOT/scripts/flutterw.sh"
COMMIT=$(git -C "$PROJECT_ROOT" rev-parse --short=12 HEAD)
# A browser keeps the files of an address for good, so work that has no commit yet gets a new one every time.
[[ -z $(git -C "$PROJECT_ROOT" status --porcelain) ]] || COMMIT+="-$(date +%s)"
BUILT="$PROJECT_ROOT/display_app/build/web"
TARGET="$PROJECT_ROOT/remote_ui/dist/preview"

cd "$PROJECT_ROOT/display_app"
"$FLUTTER" config --enable-web > /dev/null # build_display.sh switches it off, and a variable does not win over that
"$FLUTTER" pub get --enforce-lockfile > /dev/null
"$FLUTTER" build web --release --target lib/preview_main.dart --no-web-resources-cdn --pwa-strategy=none --csp --no-wasm-dry-run

# skwasm is another way to draw, which this build does not use. The symbols are for people who look for a crash in it.
rm -rf "$BUILT"/canvaskit/skwasm* "$BUILT"/flutter_service_worker.js "$BUILT"/.last_build_id "$BUILT"/version.json
find "$BUILT" -name '*.symbols' -delete
find "$BUILT" -type f ! -name '*.gz' -exec gzip -9 -n -f {} +

rm -rf "$TARGET"
mkdir -p "$TARGET"
cp -R "$BUILT" "$TARGET/$COMMIT"
rm -rf "$BUILT"
echo "✅ Live picture: $TARGET/$COMMIT ($(du -sh "$TARGET" | cut -f1))"
