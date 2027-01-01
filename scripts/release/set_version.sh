#!/bin/bash

# Gives Mirrorial another version number. It stands in backend/package.json, and this writes it everywhere else.
#   scripts/release/set_version.sh 2.4.0
# What is new goes into CHANGELOG.md and CHANGELOG.de.md by hand. scripts/test/version.test.js says when something is missing.
set -euo pipefail

PROJECT_ROOT=$(cd "$(dirname "$0")/../.." && pwd)
VERSION=${1:-}
[[ $VERSION =~ ^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$ ]] || { echo "❌ Say the new number, for example: $0 2.4.0" >&2; exit 1; }

cd "$PROJECT_ROOT"
node - "$VERSION" <<'EOF'
const fs = require('fs');
const version = process.argv[2];
for (const part of ['backend', 'remote_ui']) {
  for (const file of [`${part}/package.json`, `${part}/package-lock.json`]) {
    const content = JSON.parse(fs.readFileSync(file, 'utf8'));
    content.version = version;
    if (content.packages) content.packages[''].version = version;
    fs.writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`);
  }
}
// The guide in the README names the version in the address of the package and in the name of the tag.
for (const [file, line, next] of [
  ['display_app/pubspec.yaml', /^version: .*$/m, `version: ${version}+1`],
  ['README.md', /^Current version: .*$/m, `Current version: \`${version}\``],
  ['README.md', /^VERSION=.*$/m, `VERSION=${version}`],
]) {
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(line, next));
}
EOF
echo "✅ $VERSION. Now write what is new into CHANGELOG.md and CHANGELOG.de.md."
