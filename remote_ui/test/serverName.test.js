import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serverNameIn, setupCommandFor } from '../src/pages/system/serverName.js';

test('the name of a server, also out of a whole address', () => {
  for (const [typed, name] of Object.entries({
    'zettel.example.org': 'zettel.example.org', ' Zettel.Example.ORG ': 'zettel.example.org', 'https://zettel.example.org': 'zettel.example.org', 'http://zettel.example.org/': 'zettel.example.org',
    'https://zettel.example.org/#a-word-only-for-tests': 'zettel.example.org', 'zettel.example.org/page?a=1': 'zettel.example.org', 'müller.example': 'xn--mller-kva.example', 'a.b-c.xn--p1ai': 'a.b-c.xn--p1ai',
  })) assert.equal(serverNameIn(typed), name, typed);
});

test('what is no name gives none, and nothing of a shell gets into the command', () => {
  const wrong = [
    '', ' ', 'zettel', 'zettel.', '.example.org', 'zettel..example.org', 'zettel.example.org.', '-zettel.example.org', 'zettel-.example.org', 'zettel_1.example.org', '192.0.2.1', '1.2', '0x7f.1', 'https://[2001:db8::1]/', '[::1]',
    'zettel.example.org:8443', 'user@zettel.example.org', 'https://user:word@zettel.example.org', 'ftp://zettel.example.org', 'javascript:alert(1)', `${'a'.repeat(64)}.example.org`, `${'a.'.repeat(130)}org`,
    ...[';', '&', '|', '$', '`', '\'', '"', '\\', '(', '<', '>', '*', '~', '!', '{', '%', ' ', '\n', '\t', '\u0000', '\u202e', '\u3002'].flatMap((sign) => [`zettel${sign}.example.org`, `zettel.example.org${sign}reboot`]),
    'zettel.example.org; reboot', 'zettel.example.org && reboot', '$(reboot).example.org', '-- --help',
  ];
  for (const typed of wrong) {
    assert.equal(serverNameIn(typed), '', JSON.stringify(typed));
    assert.throws(() => setupCommandFor(typed), JSON.stringify(typed));
  }
  // Behind the name anything can stand. It is cut off.
  assert.equal(serverNameIn('https://zettel.example.org/$(reboot);`reboot`'), 'zettel.example.org');
  assert.equal(setupCommandFor('zettel.example.org'), 'curl -fsSL https://raw.githubusercontent.com/fubl84/Mirrorial/main/relay/setup.sh | sudo bash -s -- zettel.example.org');
});
