import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createSettings } from '../src/settings/createSettings.js';
import { getAt, setAt } from '../src/settings/paths.js';
import { startMirror } from './helpers/fakeMirror.js';

// The settings of one page against a mirror. The same in a browser: test/pages/shell.test.js.

const NAME = '/household/members/member_4/name';
const BIRTHDATE = '/household/members/member_4/birthdate';
const FONT = '/theme/fontSizeBase';

let mirror;
beforeEach(async (t) => {
  mirror = await startMirror({ folder: '' });
  t.after(() => mirror.stop());
});

// What app/api.js does, without the login.
const apiOf = ({ url }) => {
  const ask = async (method, path, body) => {
    const answer = await fetch(`${url}api${path}`, { method, body: JSON.stringify(body) }).catch(() => null);
    const data = await answer?.json();
    if (!answer?.ok) throw Object.assign(new Error('no'), { status: answer?.status ?? 0, isSilent: !answer, body: data, code: data?.code });
    return data;
  };
  return { get: (path) => ask('GET', path), put: (path, body) => ask('PUT', path, body), post: (path, body) => ask('POST', path, body) };
};
const storageOf = (kept = new Map()) => ({ getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) });
const open = async (storage = storageOf()) => {
  const settings = createSettings({ api: apiOf(mirror), storage });
  await settings.load();
  return settings;
};
const stored = (path) => getAt(mirror.tree(), path);
const states = () => mirror.history.length;

test('S2: two pages change different fields, and both are stored', async () => {
  const [one, two] = [await open(), await open()];
  one.set(NAME, 'Benjamin');
  two.set(BIRTHDATE, '2021-05-05');
  await one.save();
  await two.save();
  assert.equal(two.get().save.step, 'saved');
  assert.deepEqual([stored(NAME), stored(BIRTHDATE)], ['Benjamin', '2021-05-05']);
});

test('S2: the same field is a question, and each answer counts', async () => {
  for (const [whose, name] of [['mine', 'Benno'], ['theirs', 'Benjamin']]) {
    const page = await open();
    page.set(NAME, 'Benno');
    mirror.save((tree) => setAt(tree, NAME, 'Benjamin'));
    await page.save();
    assert.equal(page.get().save.step, 'asking');
    assert.equal(stored(NAME), 'Benjamin', 'nothing is stored before somebody has decided');
    await page.decide('people/member_4 name', whose);
    assert.equal(page.get().save.step, 'saved');
    assert.equal(stored(NAME), name);
    mirror.save((tree) => setAt(tree, NAME, 'Ben'));
  }
});

test('S2: a draft survives a reload, and what another page saved in the meantime too', async () => {
  const storage = storageOf();
  const before = await open(storage);
  before.set(NAME, 'Benjamin');
  mirror.save((tree) => setAt(setAt(tree, BIRTHDATE, '2021-05-05'), FONT, 24));
  const after = await open(storage);
  assert.deepEqual(after.get().changes.map(({ label }) => label), ['name']);
  await after.save();
  assert.deepEqual([stored(NAME), stored(BIRTHDATE), stored(FONT)], ['Benjamin', '2021-05-05', 24]);
});

test('S2: a draft after a reload does not go over the same field from another page', async () => {
  const storage = storageOf();
  (await open(storage)).set(NAME, 'Benno');
  mirror.save((tree) => setAt(tree, NAME, 'Benjamin'));
  const after = await open(storage);
  await after.save();
  assert.equal(after.get().save.step, 'asking');
});

test('S4: an answer that gets lost makes one state, and the next try counts as saved', async () => {
  const page = await open();
  const before = states();
  page.set(NAME, 'Benjamin');
  mirror.trouble.losesAnswers = 1;
  await page.save();
  assert.equal(page.get().save.step, 'unreached');
  assert.equal(page.get().changes.length, 1, 'the page does not know that it is stored');
  await page.save();
  assert.equal(page.get().save.step, 'saved');
  assert.equal(page.get().changes.length, 0);
  assert.equal(states(), before + 1);
});

test('S4: what was changed after a lost answer is saved too, without a question', async () => {
  const page = await open();
  page.set(NAME, 'Benjamin');
  mirror.trouble.losesAnswers = 1;
  await page.save();
  page.set(NAME, 'Benno');
  await page.save();
  assert.equal(page.get().save.step, 'saved');
  assert.equal(stored(NAME), 'Benno');
});

test('a setting that is put back is no change', async () => {
  const page = await open();
  const before = stored(NAME);
  page.set(NAME, 'Benjamin');
  assert.equal(page.get().changes.length, 1);
  page.set(NAME, before);
  assert.equal(page.get().changes.length, 0);
});

test('what is typed while a save is on its way stays', async () => {
  const page = await open();
  page.set(NAME, 'Benjamin');
  const saving = page.save();
  page.set(FONT, 24);
  await saving;
  assert.deepEqual(page.get().changes.map(({ label }) => label), ['textSize']);
  assert.equal(stored(FONT), 18);
});

test('a refused value names its field and stores nothing', async () => {
  const page = await open();
  page.set(NAME, 'Benno');
  page.set(FONT, 'big');
  await page.save();
  assert.equal(page.get().save.step, 'refused');
  assert.deepEqual(page.get().errors, [{ path: FONT, code: 'wrong_type' }]);
  assert.equal(stored(NAME), 'Ben');
  page.set(FONT, 24);
  assert.deepEqual(page.get().errors, [], 'the reason goes when the field changes');
});

test('undo goes back before the last save, and asks when somebody saved after it', async () => {
  const page = await open();
  page.set(NAME, 'Benjamin');
  await page.save();
  await page.undo();
  assert.equal(stored(NAME), 'Ben');
  assert.equal(page.get().save.step, 'restored');

  page.set(NAME, 'Benjamin');
  await page.save();
  mirror.save((tree) => setAt(tree, FONT, 24));
  await page.undo();
  const { back } = page.get();
  assert.equal(back.step, 'asking');
  assert.deepEqual(back.lost.map(({ changes }) => changes[0].path), [FONT]);
  assert.equal(stored(NAME), 'Benjamin');
  await page.goBack(back.id, back.newest);
  assert.deepEqual([stored(NAME), stored(FONT)], ['Ben', 18]);
});

test('discarded changes can be brought back', async () => {
  const page = await open();
  page.set(NAME, 'Benjamin');
  page.discard();
  assert.equal(page.get().changes.length, 0);
  page.takeBackDiscard();
  assert.equal(getAt(page.get().draft, NAME), 'Benjamin');
});
