// The earlier states of the settings, each complete in a file of its own: history/<number>.json.
//
//   State = { id, at, changes, secrets, isAnswer, values }
//     id        counts up and is never used twice. The highest one is the present state
//     at        when it was made. The clock of a mirror can be wrong after a power cut, so this is only shown
//     changes   what made it (settings/changes.js)
//     secrets   names of the keys that were replaced or removed since. Going back does not bring them back
//     isAnswer  it holds only answers and rules of the brief
//     values    all sections, as settings/sections.js cuts them. No secret is in them

const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('node:util');
const { writeJsonFileAtomic } = require('../runtime/atomicWrite');

const MOST_STATES = 20;
// Twenty answers in one evening would push out everything else.
const ANSWERS_TOGETHER_MS = 30 * 60 * 1000;

const createHistory = ({ dir, now = () => Date.now() }) => {
  const fileOf = (id) => path.join(dir, `${id}.json`);

  const ids = async () => {
    const names = await fs.promises.readdir(dir).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    return names.map((name) => /^(\d+)\.json$/.exec(name)?.[1]).filter(Boolean).map(Number).sort((a, b) => b - a);
  };

  // null for a file that nobody can read: one of them must not take the others away.
  const read = async (id) => {
    try {
      const state = JSON.parse(await fs.promises.readFile(fileOf(id), 'utf8'));
      return state?.values && Array.isArray(state.changes) && Array.isArray(state.secrets) ? { ...state, id } : null;
    } catch (error) {
      return null;
    }
  };

  const write = async (state) => {
    await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
    await writeJsonFileAtomic(fileOf(state.id), state, { spaces: 0, mode: 0o600 });
  };
  const remove = (id) => fs.promises.rm(fileOf(id), { force: true });

  // Before the first change there is no file, and the present state is number 1.
  const present = async () => {
    const [id = 1] = await ids();
    return await read(id) ?? {
      id, at: new Date(now()).toISOString(), changes: [], secrets: [], isAnswer: false, values: null,
    };
  };

  // One after the other: a Pi has little memory.
  const readAll = async (pick) => {
    const all = [];
    for (const id of await ids()) {
      const state = await read(id);
      if (state) all.push(pick(state));
    }
    return all;
  };

  // The newest first -> [{ id, at, changes, secrets }]
  const list = async () => {
    const outline = ({ id, at, changes, secrets }) => ({ id, at, changes, secrets });
    const states = await readAll(outline);
    return states.length ? states : [outline(await present())];
  };

  // Is called before the settings are written. When the power fails in between, the state before is complete here.
  //   -> undo(), for a save that fails
  const add = async ({ before, after, changes, isAnswer = false }) => {
    const last = await present();
    const age = now() - Date.parse(last.at);
    const isTogether = isAnswer && last.isAnswer && age >= 0 && age < ANSWERS_TOGETHER_MS;
    const next = { id: last.id + 1, at: new Date(now()).toISOString(), changes, secrets: [], isAnswer, values: after };
    if (isTogether) {
      const paths = new Set(last.changes.map((change) => change.path));
      await write({ ...next, at: last.at, changes: [...last.changes, ...changes.filter((change) => !paths.has(change.path))], secrets: last.secrets });
      await remove(last.id);
      return async () => {
        await write(last);
        await remove(next.id);
      };
    }
    // An edit by hand, or something that the mirror chose by itself, belongs to the state in which it happened.
    if (!isDeepStrictEqual(last.values, before)) await write({ ...last, values: before });
    await write(next);
    return () => remove(next.id);
  };

  const forgetOldest = async () => {
    for (const id of (await ids()).slice(MOST_STATES)) await remove(id);
  };

  // Keys were replaced or removed while this state was the present one.
  const noteSecrets = async (id, names, values) => {
    const state = await read(id) ?? { ...await present(), id };
    await write({ ...state, values: state.values ?? values, secrets: [...new Set([...state.secrets, ...names])] });
  };

  return { add, forgetOldest, list, noteSecrets, present, read, readAll };
};

module.exports = { MOST_STATES, createHistory };
