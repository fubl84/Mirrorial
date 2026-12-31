import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  addressOf, closeNote, closePair, makeSealer, makeSigner, newNoteId, newSecret, publicKeyOf, readLink, sign,
} from '../../backend/src/phones/letters.mjs';
import {
  NoAnswer, Refusal, askToTakeAway, hear, sendNote,
} from '../../remote_ui/phone/relay.js';
import {
  HOUR, WORD, startRelay,
} from './helpers/ends.js';
import {
  letIn, startHome, switchOn, until, usePhone,
} from './helpers/home.js';

// The whole way of a note, with the real phone, the real relay and the real mirror, and what happens to somebody who tries to get in
// between. It holds the ends together: what one of them signs, the other two have to understand.

const MINUTE = 60_000;
const setUp = async (t, limits) => {
  const relay = await startRelay(t, { limits });
  relay.time = Date.now(); // the phone goes by the clock of this computer
  const home = await startHome(t, relay);
  await switchOn(home, relay);
  return { relay, home };
};
const noteWith = (relay, text, more = {}) => ({ kind: 'note', id: newNoteId(), until: relay.time + HOUR, text, lasts: 'today', writesItself: false, sent: relay.time, ...more });
const send = async (relay, phone, text, more) => {
  const note = noteWith(relay, text, more);
  await sendNote(phone, note, relay.url());
  return note;
};
const isThere = (home, text) => until(async () => (await home.list()).find((note) => note.text === text), text);
const stateOf = (relay, phone, note, state) => until(async () => (await hear(phone, relay.url()))?.[note.id]?.state === state, `the phone hears ${state}`);

test('from the code to the glass and back', async (t) => {
  const { relay, home } = await setUp(t);
  const { link, pairing } = await home.phones.invite({ person: 'member_1' });
  assert.equal(pairing.step, 'open');
  assert.match(link, /^http:\/\/127\.0\.0\.1:\d+\/#1\./);
  const phone = await usePhone(relay, link);
  assert.equal(await hear(phone, relay.url()), null, 'nobody is in before somebody has said yes');
  const asking = await until(async () => ((await home.phones.show()).pairing.step === 'asking' ? (await home.phones.show()).pairing : null));
  assert.deepEqual([asking.number, asking.device, asking.name], [phone.number, 'iphone', 'Lena Muster']);
  await assert.rejects(home.phones.letIn('000000'), { code: 'nobody_asks' });
  const { phones } = await home.phones.letIn(phone.number);
  assert.deepEqual(phones.map(({ name, device, last }) => [name, device, last]), [['Lena Muster', 'iphone', null]]);
  assert.deepEqual(await until(() => hear(phone, relay.url())), {});

  const note = await send(relay, phone, 'Bin in 20 Minuten da ♥', { writesItself: true });
  const shown = await isThere(home, 'Bin in 20 Minuten da ♥');
  assert.deepEqual([shown.from.name, shown.source, shown.writesItself, Date.parse(shown.until), Date.parse(shown.sent)], ['Lena', 'phone', true, note.until, note.sent]);
  await stateOf(relay, phone, note, 'home');
  relay.time += MINUTE;
  await home.notes.show(shown.id);
  await stateOf(relay, phone, note, 'shown');
  assert.equal((await hear(phone, relay.url()))[note.id].at, relay.time);

  await askToTakeAway(phone, note, newNoteId(), relay.url());
  await until(async () => !(await home.list()).length);
  await stateOf(relay, phone, note, 'away');
});

test('the relay never sees a word, a name or the secret of the code', async (t) => {
  const { relay, home } = await setUp(t);
  const phone = await letIn(home, relay, { person: 'member_1' });
  await send(relay, phone, 'Geheimer Gruß');
  await isThere(home, 'Geheimer Gruß');
  const heard = home.asked.map(({ body }) => body).join('\n');
  for (const word of ['Geheimer', 'Lena', 'member_1', phone.number]) assert.ok(!heard.includes(word), word);
  const [short, long] = [await closeNote(phone, noteWith(relay, 'a')), await closeNote(phone, noteWith(relay, 'ä'.repeat(140)))];
  assert.equal(short.body.length, long.body.length, 'not even how long it is');
});

test('a mirror that was off gets what has waited, and what is over stays away', async (t) => {
  const { relay, home } = await setUp(t);
  const phone = await letIn(home, relay, { person: 'member_1' });
  await home.phones.stop();
  await send(relay, phone, 'Wartet bis morgen', { until: relay.time + 10 * HOUR });
  await send(relay, phone, 'Zu spät');
  relay.time += 8 * HOUR;
  home.isSure = false;
  await home.restart();
  await until(async () => (await home.phones.show()).connection.state === 'clock');
  assert.deepEqual(await home.list(), [], 'with a wrong clock it judges nothing');
  home.isSure = true;
  await isThere(home, 'Wartet bis morgen');
  assert.equal((await home.list()).length, 1);
});

test('a relay that starts again loses nothing', async (t) => {
  const place = mkdtempSync(join(tmpdir(), 'mirrorial-way-'));
  t.after(() => rmSync(place, { recursive: true, force: true }));
  const relay = await startRelay(t, { file: join(place, 'relay.sqlite') });
  relay.time = Date.now();
  const home = await startHome(t, relay);
  await switchOn(home, relay);
  const phone = await letIn(home, relay, { person: 'member_1' });
  await send(relay, phone, 'Vorher');
  await isThere(home, 'Vorher');
  await relay.restart();
  await send(relay, phone, 'Nachher');
  await isThere(home, 'Nachher');
});

test('what the relay itself could try', async (t) => {
  const { relay, home } = await setUp(t);
  const [lena, other] = [await letIn(home, relay, { person: 'member_1' }), await letIn(home, relay, { name: 'Oma' })];
  const mine = async (text, more, phone = lena) => {
    const note = noteWith(relay, text, more);
    return { ...await closeNote(phone, note), id: note.id };
  };
  const good = await mine('Viel Glück heute');
  const change = (letter, more) => ({ ...letter, body: JSON.stringify({ ...JSON.parse(letter.body), ...more }) });
  await sendNote(lena, noteWith(relay, 'Erst'), relay.url());
  await isThere(home, 'Erst');

  home.isTaken = () => true;
  await home.bring(good);
  delete home.isTaken;
  await isThere(home, 'Viel Glück heute');
  assert.equal(await home.bring(good), 'seen before');
  const fresh = await mine('Neu');
  assert.equal(await home.bring(change(fresh, { until: relay.time + 2 * HOUR })), 'signature', 'a later end');
  assert.equal(await home.bring(change(fresh, { id: newNoteId() })), 'signature', 'another id');
  assert.equal(await home.bring(change(fresh, { from: 'AAAAAAAAAAAAAAAA' })), 'unknown phone', 'a sender that it has made up');
  assert.equal(await home.bring(change(fresh, { from: other.id })), 'signature', 'the name of somebody else');
  const bytes = Buffer.from(JSON.parse(fresh.body).ct, 'base64url');
  bytes[40] ^= 1;
  assert.equal(await home.bring(change(fresh, { ct: bytes.toString('base64url') })), 'signature', 'one bit');
  assert.equal(await home.bring({ body: '{' }), 'unreadable');
  assert.equal(await home.bring({ body: '[]' }), 'unreadable');
  assert.equal(await home.bring({ body: '{"from":"__proto__"}' }), 'unknown phone');
  const stolen = JSON.stringify({ ...JSON.parse(fresh.body), from: other.id });
  assert.equal(await home.bring({ body: stolen, signature: await other.sign('note', stolen) }), 'closed', 'a phone that signs the note of another one as its own');
  assert.equal(await home.bring(await mine('x', { until: relay.time + 72 * HOUR })), 'too long');
  assert.equal(await home.bring(await mine('x', { until: relay.time })), 'over');
  assert.equal(await home.bring(await mine('a'.repeat(141))), 'content');
  assert.equal(await home.bring(await mine('\u202e\u200b')), 'content');
  assert.equal(await home.bring(await mine('x', { lasts: 'forever' })), 'content');
  const elsewhere = JSON.stringify({ ...JSON.parse(fresh.body), to: 'AAAAAAAAAAAAAAAAAAAAAA' });
  assert.equal(await home.bring({ body: elsewhere, signature: await lena.sign('note', elsewhere) }), 'other mirror');
  assert.equal(await home.bring({ kind: 'pair', body: '{}' }), 'no code is open');
  assert.deepEqual((await home.list()).map(({ text }) => text), ['Erst', 'Viel Glück heute']);
  await send(relay, lena, 'Und es geht noch');
  await isThere(home, 'Und es geht noch');

  // The other way round: the phone believes only what the mirror has signed.
  const [another, sealer] = [await makeSigner(true), await makeSealer()];
  assert.notEqual(await addressOf(await publicKeyOf(another), sealer.public), lena.to);
  await assert.rejects(hear({ ...lena, sealKey: sealer.public }, relay.url()), NoAnswer, 'other keys for the same address');
});

test('a phone can only take away its own notes', async (t) => {
  const { relay, home } = await setUp(t);
  const [lena, other] = [await letIn(home, relay, { person: 'member_1' }), await letIn(home, relay, { name: 'Oma' })];
  const note = await send(relay, lena, 'Von Lena');
  await isThere(home, 'Von Lena');
  await home.notes.add({ id: 'note_00000000000000aa', text: 'Von zu Hause', from: null, lasts: 'today', writesItself: false });
  await askToTakeAway(other, note, newNoteId(), relay.url());
  await askToTakeAway(lena, { ...note, id: '00000000000000aa' }, newNoteId(), relay.url());
  await send(relay, other, 'Von Oma');
  await isThere(home, 'Von Oma');
  assert.deepEqual((await home.list()).map(({ text }) => text), ['Von Lena', 'Von zu Hause', 'Von Oma']);
});

test('a phone that is removed is out at once, also when the relay does not hear of it', async (t) => {
  const { relay, home } = await setUp(t);
  const [lena, other] = [await letIn(home, relay, { person: 'member_1' }), await letIn(home, relay, { name: 'Oma' })];
  const late = await closeNote(lena, noteWith(relay, 'Kurz davor'));
  const { phones } = await home.phones.remove(lena.id);
  assert.deepEqual(phones.map(({ name }) => name), ['Oma']);
  assert.equal(await home.bring(late), 'unknown phone', 'what the relay still has of it');
  await until(async () => await hear(lena, relay.url()) === null);
  await assert.rejects(send(relay, lena, 'Noch einmal'), (error) => error instanceof Refusal && error.code === 'refused');
  await home.restart();
  await home.isListening();
  assert.equal(await home.bring(late), 'unknown phone');
  await send(relay, other, 'Ich darf');
  await isThere(home, 'Ich darf');
});

test('a code is good for one phone and for ten minutes, and a wrong one for nobody', async (t) => {
  const { relay, home } = await setUp(t);
  const { link } = await home.phones.invite({ person: 'member_1' });
  assert.equal(await usePhone(relay, link.replace(/\.[\w-]{43}\./, `.${newSecret()}.`)), null, 'another secret');
  assert.ok(await usePhone(relay, link));
  assert.equal(await usePhone(relay, link), null, 'a second phone');
  await until(async () => (await home.phones.show()).pairing.step === 'asking');
  await home.phones.turnAway();
  assert.equal((await home.phones.show()).pairing, null);

  const { link: later } = await home.phones.invite({ person: 'member_1' });
  relay.time += 10 * MINUTE;
  assert.equal(await usePhone(relay, later), null);
  assert.equal((await home.phones.show()).pairing, null);
  assert.deepEqual((await home.phones.show()).phones, []);
});

test('who knows the address but not the secret of the code cannot ask to be let in', async (t) => {
  const { relay, home } = await setUp(t);
  const { link } = await home.phones.invite({ person: 'member_1' });
  const { to, sealKey, secret } = readLink(link);
  const pair = await makeSigner(false);
  const key = await publicKeyOf(pair);
  // The relay sees the slot, so it can put a letter of its own there. It is closed for the right mirror, but without the secret.
  const forged = JSON.parse(await closePair({ to, sealKey, secret: newSecret() }, { key, device: 'iphone', signature: await sign(pair.privateKey, 'pair', 'x') }));
  forged.slot = JSON.parse(await closePair({ to, sealKey, secret }, {})).slot;
  assert.equal(await home.bring({ kind: 'pair', body: JSON.stringify(forged) }), 'another code');
  const unsigned = await closePair({ to, sealKey, secret }, { key, device: 'iphone', signature: await sign(pair.privateKey, 'pair', 'x') });
  assert.equal(await home.bring({ kind: 'pair', body: unsigned }), 'another code', 'a key that has not signed');
  assert.equal((await home.phones.show()).pairing.step, 'open', 'and the right phone can still come');
});

test('ten notes in an hour from one phone, and twenty at the same time', async (t) => {
  const { relay, home } = await setUp(t);
  const phones = [await letIn(home, relay, { person: 'member_1' }), await letIn(home, relay, { name: 'Oma' }), await letIn(home, relay, { name: 'Opa' })];
  const notes = [];
  for (let count = 0; count < 11; count += 1) {
    notes.push(await send(relay, phones[0], `Nr. ${count}`));
    await stateOf(relay, phones[0], notes[count], count < 10 ? 'home' : 'often');
  }
  for (let count = 0; count < 10; count += 1) await stateOf(relay, phones[1], await send(relay, phones[1], `Oma ${count}`), 'home');
  await stateOf(relay, phones[2], await send(relay, phones[2], 'Der eine zu viel'), 'full');
  assert.equal((await home.list()).length, 20);
});

test('what stands below a note is what the mirror knows now', async (t) => {
  const { relay, home } = await setUp(t);
  const [lena, ben] = [await letIn(home, relay, { person: 'member_1' }), await letIn(home, relay, { person: 'member_2' })];
  await send(relay, ben, 'Von Ben');
  assert.equal((await isThere(home, 'Von Ben')).from.name, '', 'his name may not be on the mirror');
  home.household = { members: [{ ...home.household.members[1], name: 'Benjamin Muster', shareInBrief: true }] };
  await send(relay, ben, 'Noch einmal Ben');
  assert.equal((await isThere(home, 'Noch einmal Ben')).from.name, 'Benjamin');
  await send(relay, lena, 'Ich wohne nicht mehr hier');
  assert.equal((await isThere(home, 'Ich wohne nicht mehr hier')).from, null);
  assert.deepEqual((await home.phones.show()).phones.map(({ name, hasMovedOut }) => [name, hasMovedOut]), [['Lena Muster', true], ['Benjamin Muster', false]]);
});

test('a new address ends everything that was before', async (t) => {
  const { relay, home } = await setUp(t);
  const phone = await letIn(home, relay, { person: 'member_1' });
  const before = JSON.parse(readFileSync(home.paths.phones, 'utf8'));
  assert.equal(statSync(home.paths.phones).mode & 0o777, 0o600);
  assert.deepEqual((await home.phones.makeNewAddress()).phones, []);
  await home.isListening();
  const after = JSON.parse(readFileSync(home.paths.phones, 'utf8'));
  assert.notEqual(before.keys.sign.public, after.keys.sign.public);
  await until(async () => await hear(phone, relay.url()) === null);
  await assert.rejects(send(relay, phone, 'Kommt nie an'), Refusal);
  await letIn(home, relay, { name: 'Oma' });
});

test('switched off, nothing of the mirror is left at the relay, and switched on again the phones of before write', async (t) => {
  const { relay, home } = await setUp(t);
  const phone = await letIn(home, relay, { person: 'member_1' });
  const { isForgotten, phones } = await home.phones.switchTo(false);
  assert.deepEqual([isForgotten, phones.length], [true, 1]);
  assert.equal(await hear(phone, relay.url()), null);
  await assert.rejects(send(relay, phone, 'Kommt nie an'), Refusal);
  await home.phones.switchTo(true);
  await until(() => hear(phone, relay.url()), 'the phone of before is known again');
  await send(relay, phone, 'Und wieder da');
  await isThere(home, 'Und wieder da');
});

test('a mirror without the word of the relay is told so', async (t) => {
  const { relay, home } = await setUp(t);
  await home.phones.setServer(`${relay.url()}/#not-${WORD}`);
  await until(async () => (await home.phones.show()).connection.state === 'refused');
  await home.phones.setServer(`${relay.url()}/#${WORD}`);
  await home.isListening();
  await home.phones.switchTo(false);
  const { length } = home.asked;
  await new Promise((resolve) => { setTimeout(resolve, 100); });
  assert.equal(home.asked.length, length, 'and while it is off, it asks nothing');
});
