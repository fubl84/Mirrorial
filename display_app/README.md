# Mirrorial Display

The display app is a Flutter project.

## Local verification

From the repository root, use the wrapper scripts instead of calling `flutter` directly:

```bash
./scripts/flutterw.sh --version
./scripts/check_display.sh
```

If the wrapper cannot find a Flutter SDK, follow [../FLUTTER_SETUP.md](../FLUTTER_SETUP.md).

## Fonts

`fonts/` holds the three weights of Roboto that the display uses (Apache License 2.0, 250 kB together). They are part of the bundle, so the display needs no internet for them, also at the first start after an update. They are the files that `google_fonts` would download. The other fonts of the settings page are downloaded when they are chosen, and kept on the device.

## Pictures of the brief

`test/goldens/` holds pictures of the daily brief with this font. They are compared on Linux x64 with Flutter 3.38.4, the version of `scripts/build_display.sh`, and skipped everywhere else. After a wanted change, draw them again and look at each one:

```bash
cd display_app && ../scripts/flutterw.sh test --update-goldens test/brief_golden_test.dart
```

## macOS development

```bash
./scripts/run_mac.sh
```

That starts the backend, the Remote UI, and the Flutter macOS display app.
