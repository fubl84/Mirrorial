#!/bin/bash

set -euo pipefail

PROJECT_ROOT=$(cd "$(dirname "$0")/.." && pwd)
FLUTTER="$PROJECT_ROOT/scripts/flutterw.sh"

cd "$PROJECT_ROOT/display_app"

"$FLUTTER" --version
"$FLUTTER" pub get
"$FLUTTER" analyze
"$FLUTTER" test
# The festive days start and end at midnight on the mirror, wherever it hangs.
for zone in Pacific/Kiritimati America/Los_Angeles; do
  TZ="$zone" "$FLUTTER" test test/festive_days_test.dart test/birthday_days_test.dart
done
# The nights in which the clocks are changed, in two places where people do that.
for zone in Europe/Berlin America/Los_Angeles; do
  TZ="$zone" "$FLUTTER" test test/hours_ahead_nights_test.dart test/departures_nights_test.dart test/day_scene_nights_test.dart
done
