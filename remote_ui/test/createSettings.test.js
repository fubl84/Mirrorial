import './helpers/zone.js';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createSettings } from '../src/settings/createSettings.js';
import { getAt, setAt } from '../src/settings/paths.js';
import { startMirror } from './helpers/mirror.js';

// The settings of one page against a mirror. The same in a browser: test/pages/shell.test.js.

const NAME = '/household/members/member_4/name';
const BIRTHDATE = '/household/members/member_4/birthdate';
const FONT = '/theme/fontSizeBase';
const TILES = '/modules/ha_1/config/entityCards';

let mirror;
beforeEach(async (t) => {
  mirror = await startMirror();
  t.after(() => mirror.close());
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
const stored = async (path) => getAt(await mirror.tree(), path);
const states = async () => (await mirror.states()).length;
const idsIn = (list) => list.map(({ id, entityId }) => id ?? entityId);

test('S2: two pages change different fields, and both are stored', async () => {
  const [one, two] = [await open(), await open()];
  one.set(NAME, 'Benjamin');
  two.set(BIRTHDATE, '2021-05-05');
  await one.save();
  await two.save();
  assert.equal(two.get().save.step, 'saved');
  assert.deepEqual([await stored(NAME), await stored(BIRTHDATE)], ['Benjamin', '2021-05-05']);
});

test('S2: the same field is a question, and each answer counts', async () => {
  for (const [whose, name] of [['mine', 'Benno'], ['theirs', 'Benjamin']]) {
    const page = await open();
    page.set(NAME, 'Benno');
    await mirror.edit((tree) => setAt(tree, NAME, 'Benjamin'));
    await page.save();
    assert.equal(page.get().save.step, 'asking');
    assert.equal(await stored(NAME), 'Benjamin', 'nothing is stored before somebody has decided');
    await page.decide(page.get().both[0].key, whose);
    assert.equal(page.get().save.step, 'saved');
    assert.equal(await stored(NAME), name);
    await mirror.edit((tree) => setAt(tree, NAME, 'Ben'));
  }
});

test('S2: a question that waits goes away when the same is typed here, and else asks about what stands here now', async () => {
  const page = await open();
  page.set(NAME, 'Benno');
  await mirror.edit((tree) => setAt(tree, NAME, 'Benjamin'));
  await page.save();
  page.rest();
  page.set(NAME, 'Benjamin');
  assert.deepEqual(page.get().both, []);
  page.set(NAME, 'Bennie');
  await page.save();
  assert.equal(page.get().save.step, 'saved', 'it was changed after somebody had seen the other name');
  assert.equal(await stored(NAME), 'Bennie');
});

test('S2: a person who is kept or brought back stands where everybody knows it', async () => {
  const PERSON = '/household/members/member_2';
  for (const [change, whose] of [[undefined, 'theirs'], ['Leni', 'mine']]) {
    const page = await open();
    const before = idsIn(page.get().draft.household.members);
    page.set(change ? `${PERSON}/name` : PERSON, change);
    await mirror.edit((tree) => (change ? setAt(tree, PERSON, undefined) : setAt(tree, `${PERSON}/name`, 'Helena')));
    await page.save();
    assert.equal(page.get().save.step, 'asking');
    await page.decide(page.get().both[0].key, whose);
    assert.equal(page.get().save.step, 'saved');
    assert.deepEqual(idsIn(await stored('/household/members')), before);
  }
});

test('S2: a calendar that comes back brings its owner and its colour, also from the sections that nothing was changed in here', async () => {
  const id = 'calendar_source_2';
  const before = await mirror.tree();
  const page = await open();
  page.set(`/sources/${id}/name`, 'Schule 3c');
  // The mirror takes a calendar that is gone out of everything.
  await mirror.edit((tree) => setAt(tree, `/sources/${id}`, undefined));
  await page.save();
  assert.deepEqual(page.get().both.map(({ key }) => key).filter((key, index, all) => all.indexOf(key) === index), [`gone people/${id}`]);
  await page.decide(`gone people/${id}`, 'mine');
  assert.equal(page.get().save.step, 'saved');
  assert.deepEqual(await mirror.tree(), setAt(before, `/sources/${id}/name`, 'Schule 3c'));
});

test('S2: the order of another device does not take away a tile that is new here', async () => {
  const page = await open();
  const tiles = getAt(page.get().draft, TILES);
  page.set(TILES, [tiles[1], tiles[0], ...tiles.slice(2)]);
  await mirror.edit((tree) => setAt(tree, TILES, tiles.toReversed()));
  await page.save();
  page.rest();
  page.set(TILES, [...getAt(page.get().draft, TILES), { ...tiles[0], entityId: 'light.neu' }]);
  await page.save();
  await page.decide(page.get().both[0].key, 'theirs');
  assert.deepEqual(idsIn(await stored(TILES)), [...idsIn(tiles).reverse(), 'light.neu'].toSorted((a, b) => (a === 'light.neu') - (b === 'light.neu')));
});

test('S2: a draft that nobody can read any more does not keep the page from opening', async () => {
  for (const text of ['{', 'null', '{"version":2,"sections":{},"draft":null}', '{"version":2,"sections":{"mirror":null},"draft":{},"both":[]}']) {
    const page = await open(storageOf(new Map([['mirrorial.draft', text]])));
    assert.deepEqual([page.get().step, page.get().changes], ['ready', []], text);
  }
});

test('S2: a draft that does not fit the settings any more does not keep the page from opening', async () => {
  const storage = storageOf();
  (await open(storage)).set(NAME, 'Benno');
  const kept = JSON.parse(storage.getItem('mirrorial.draft'));
  kept.both = {};
  storage.setItem('mirrorial.draft', JSON.stringify(kept));
  const page = await open(storage);
  assert.deepEqual([page.get().step, page.get().changes, storage.getItem('mirrorial.draft')], ['ready', [], null]);
});

test('S2: a draft survives a reload, and what another page saved in the meantime too', async () => {
  const storage = storageOf();
  const before = await open(storage);
  before.set(NAME, 'Benjamin');
  await mirror.edit((tree) => setAt(setAt(tree, BIRTHDATE, '2021-05-05'), FONT, 24));
  const after = await open(storage);
  assert.deepEqual(after.get().changes.map(({ label }) => label), ['name']);
  await after.save();
  assert.deepEqual([await stored(NAME), await stored(BIRTHDATE), await stored(FONT)], ['Benjamin', '2021-05-05', 24]);
});

test('S2: a draft after a reload does not go over the same field from another page', async () => {
  const storage = storageOf();
  (await open(storage)).set(NAME, 'Benno');
  await mirror.edit((tree) => setAt(tree, NAME, 'Benjamin'));
  const after = await open(storage);
  await after.save();
  assert.equal(after.get().save.step, 'asking');
});

test('S4: an answer that gets lost makes one state, and the next try counts as saved', async () => {
  const page = await open();
  const before = await states();
  page.set(NAME, 'Benjamin');
  mirror.trouble.losesAnswers = 1;
  await page.save();
  assert.equal(page.get().save.step, 'unreached');
  assert.equal(page.get().changes.length, 1, 'the page does not know that it is stored');
  await page.save();
  assert.equal(page.get().save.step, 'saved');
  assert.equal(page.get().changes.length, 0);
  assert.equal(await states(), before + 1);
});

test('S4: what was changed after a lost answer is saved too, without a question', async () => {
  const page = await open();
  page.set(NAME, 'Benjamin');
  mirror.trouble.losesAnswers = 1;
  await page.save();
  page.set(NAME, 'Benno');
  await page.save();
  assert.equal(page.get().save.step, 'saved');
  assert.equal(await stored(NAME), 'Benno');
});

test('S4: what was typed on after a lost answer is no question about the own earlier value', async () => {
  const page = await open();
  page.set(NAME, 'Benjamin');
  mirror.trouble.losesAnswers = 1;
  await page.save();
  assert.equal(await stored(NAME), 'Benjamin');
  page.set(NAME, 'Benno');
  mirror.trouble.dropsSaves = true;
  await page.save();
  mirror.trouble.dropsSaves = false;
  page.set(FONT, 20);
  await page.save();
  assert.deepEqual([page.get().save.step, page.get().both], ['saved', []]);
  assert.deepEqual([await stored(NAME), await stored(FONT)], ['Benno', 20]);
});

test('S4: after a lost answer the own earlier value is no question, also after a reload and when another device has saved something beside it', async () => {
  const storage = storageOf();
  const before = await open(storage);
  before.set(NAME, 'Benjamin');
  mirror.trouble.losesAnswers = 1;
  await before.save();
  before.set(NAME, 'Benno');
  await mirror.edit((tree) => setAt(tree, BIRTHDATE, '2021-05-05')); // in the same section
  const after = await open(storage);
  await after.save();
  assert.deepEqual([after.get().save.step, after.get().both], ['saved', []]);
  assert.deepEqual([await stored(NAME), await stored(BIRTHDATE)], ['Benno', '2021-05-05']);
});

test('S4: a page that is thrown away during a save knows its own value again', async () => {
  const storage = storageOf();
  const before = await open(storage);
  before.set(NAME, 'Benjamin');
  let arrived;
  const isStored = new Promise((resolve) => { arrived = resolve; });
  const hanging = { ...apiOf(mirror), put: async (path, body) => { await apiOf(mirror).put(path, body); arrived(); return new Promise(() => {}); } };
  const page = createSettings({ api: hanging, storage });
  await page.load();
  page.save();
  await isStored;
  page.set(NAME, 'Benno');
  const after = await open(storage);
  await after.save();
  assert.deepEqual([after.get().save.step, after.get().both, await stored(NAME)], ['saved', [], 'Benno']);
});

test('S2: what somebody else saved after a lost answer is a question all the same', async () => {
  const page = await open();
  page.set(NAME, 'Benjamin');
  mirror.trouble.losesAnswers = 1;
  await page.save();
  await mirror.edit((tree) => setAt(tree, NAME, 'Bennet'));
  page.set(NAME, 'Benno');
  await page.save();
  assert.equal(page.get().save.step, 'asking');
});

test('S4: the save goes on by itself when the mirror is back, but does not ask forever', async () => {
  const page = await open();
  const before = await states();
  page.set(NAME, 'Benjamin');
  mirror.trouble.losesAnswers = 1;
  await page.save();
  await page.resume();
  assert.deepEqual([page.get().save.step, await states()], ['saved', before + 1]);

  page.set(NAME, 'Benno');
  mirror.trouble.dropsSaves = true;
  await page.save();
  const asked = () => mirror.requests.filter(({ method }) => method === 'PUT').length;
  const first = asked();
  for (let count = 0; count < 9; count += 1) await page.resume();
  assert.equal(asked() - first, 3);
  assert.deepEqual([page.get().save.step, page.get().changes.length], ['unreached', 1]);
  mirror.trouble.dropsSaves = false;
  await page.save();
  assert.equal(await stored(NAME), 'Benno');
});

test('a setting that is put back is no change', async () => {
  const page = await open();
  const before = await stored(NAME);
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
  assert.equal(await stored(FONT), 18);
});

test('a refused value names its field and stores nothing', async () => {
  const page = await open();
  page.set(NAME, 'Benno');
  page.set(FONT, 'big');
  await page.save();
  assert.equal(page.get().save.step, 'refused');
  assert.deepEqual(page.get().errors, [{ path: FONT, code: 'wrong_type' }]);
  assert.equal(await stored(NAME), 'Ben');
  page.set(FONT, 24);
  assert.deepEqual(page.get().errors, [], 'the reason goes when the field changes');
});

test('a calendar that comes back when somebody goes back has its link again', async () => {
  const page = await open();
  const LINK = 'calendar.calendar_source_2';
  const before = page.get().secrets[LINK];
  assert.ok(before.host);
  await mirror.edit((tree) => setAt(tree, '/sources/calendar_source_2', undefined));
  await page.load();
  assert.equal(page.get().secrets[LINK], undefined);
  const { newest, states: [, { id }] } = await page.loadHistory();
  await page.goBack(id, newest);
  assert.deepEqual([page.get().save.step, page.get().secrets[LINK]], ['restored', before]);
});

test('undo goes back before the last save, and asks when somebody saved after it', async () => {
  const page = await open();
  page.set(NAME, 'Benjamin');
  await page.save();
  await page.undo();
  assert.equal(await stored(NAME), 'Ben');
  assert.equal(page.get().save.step, 'restored');

  page.set(NAME, 'Benjamin');
  await page.save();
  await mirror.edit((tree) => setAt(tree, FONT, 24));
  await page.undo();
  const { back } = page.get();
  assert.equal(back.step, 'asking');
  assert.deepEqual(back.lost.map(({ changes }) => changes[0].path), [FONT]);
  assert.equal(await stored(NAME), 'Benjamin');
  await page.goBack(back.id, back.newest);
  assert.deepEqual([await stored(NAME), await stored(FONT)], ['Ben', 18]);
});

test('the reason at a list of words goes when the words change', async () => {
  const EMAILS = '/household/members/member_4/emails';
  const page = await open();
  page.set(EMAILS, ['ben@example.com', `${'b'.repeat(500)}@example.com`]);
  await page.save();
  assert.deepEqual(page.get().errors, [{ path: `${EMAILS}/1`, code: 'too_long' }], 'the mirror names the word by its number');
  page.set(NAME, 'Benno');
  assert.equal(page.get().errors.length, 1, 'another field changes nothing about it');
  page.set(EMAILS, ['ben@example.com']);
  assert.deepEqual(page.get().errors, []);
});

test('Undo pressed twice goes back once and asks nothing', async () => {
  const page = await open();
  page.set(NAME, 'Benjamin');
  await page.save();
  await Promise.all([page.undo(), page.undo()]);
  assert.deepEqual([page.get().back, page.get().save.step, await stored(NAME)], [null, 'restored', 'Ben']);
});

test('after a lost answer nobody knows which state is the own one, so Undo does not take back what somebody else saved', async () => {
  const page = await open();
  page.set(NAME, 'Benjamin');
  mirror.trouble.losesAnswers = 1;
  await page.save();
  await mirror.edit((tree) => setAt(tree, FONT, 24));
  await page.save();
  assert.deepEqual(page.get().save, { step: 'saved', newest: null });
  await page.undo();
  assert.deepEqual([await stored(NAME), await stored(FONT)], ['Benjamin', 24]);
});

test('an answer from before going back does not come over it', async () => {
  const page = await open();
  page.set(NAME, 'Benjamin');
  await page.save();
  const before = await mirror.readSettings();
  const until = async (isTrue) => { while (!isTrue()) await new Promise((resolve) => { setTimeout(resolve, 1); }); };
  // The page asks while it goes back. The answer is from before, and comes when the page is back already.
  let isAsked = false;
  mirror.trouble.holds = async (method, path) => {
    if (path.endsWith('/restore')) await until(() => isAsked);
    if (path !== '/settings' || isAsked) return undefined;
    isAsked = true;
    await until(() => getAt(page.get().saved, NAME) === 'Ben');
    return [200, before];
  };
  const going = page.undo();
  await until(() => mirror.requests.some(({ path }) => path.endsWith('/restore')));
  await Promise.all([page.load(), going]);
  assert.equal(getAt(page.get().draft, NAME), 'Ben');
});

test('discarded changes can be brought back', async () => {
  const page = await open();
  page.set(NAME, 'Benjamin');
  page.discard();
  assert.equal(page.get().changes.length, 0);
  page.takeBackDiscard();
  assert.equal(getAt(page.get().draft, NAME), 'Benjamin');
});
