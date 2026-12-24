// The earlier states of the settings, each complete in a file of its own: history/<number>.json.
//
//   State = { id, at, changes, cause, secrets, isAnswer, values }
//     id        counts up and is never used twice. The highest one is the present state
//     at        when it was made. The clock of a mirror can be wrong after a power cut, so this is only shown
//     changes   what made it (settings/changes.js)
//     cause     { kind: 'backup' | 'restore', at } when all settings were replaced at once: by a backup file that was made then,
//               or by the state from then. Otherwise null
//     secrets   names of the keys that were replaced or removed since. Going back does not bring them back
//     isAnswer  it holds only answers and rules of the brief
//     values    all sections, as settings/sections.js cuts them. No secret is in them

const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('node:util');
const { getLocalDateKey, resolveTimeZone } = require('../time/zone');
const { joinChanges } = require('./changes');
const { writeOwn } = require('./files');

const MOST_STATES = 20;
// And of the days before them the last state of each. Somebody who saves after every little thing makes twenty states in an
// hour, and still finds yesterday's mirror.
const MOST_DAYS = 7;
// Twenty answers in one evening would push out everything else.
const ANSWERS_TOGETHER_MS = 30 * 60 * 1000;

const dayOf = (state) => {
  const at = Date.parse(state?.at);
  return Number.isNaN(at) ? null : getLocalDateKey(at, resolveTimeZone(state.values.system?.system?.timezone));
};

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
    await writeOwn([[fileOf(state.id), JSON.stringify(state)]]);
  };
  const remove = (id) => fs.promises.rm(fileOf(id), { force: true });

  // Before the first change there is no file, and the present state is number 1.
  const present = async () => {
    const [id = 1] = await ids();
    return await read(id) ?? {
      id, at: new Date(now()).toISOString(), changes: [], secrets: [], isAnswer: false, values: null,
    };
  };

  // The newest one that can be read, or null.
  const newest = async () => {
    for (const id of await ids()) {
      const state = await read(id);
      if (state) return state;
    }
    return null;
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

  // The present one first, also when its file is not there or broken -> [{ id, at, changes, cause, secrets }]
  const list = async () => {
    const outline = ({ id, at, changes, cause = null, secrets }) => ({ id, at, changes, cause, secrets });
    const [now, states] = [outline(await present()), await readAll(outline)];
    return [now, ...states.filter(({ id }) => id !== now.id)];
  };

  const forgetOld = async () => {
    const [last, ...older] = (await ids()).slice(MOST_STATES - 1);
    if (!older.length) return;
    const days = new Set([dayOf(await read(last))]);
    for (const id of older) {
      const day = dayOf(await read(id));
      if (day && !days.has(day) && days.size <= MOST_DAYS) days.add(day);
      else await remove(id);
    }
  };

  // Is called before the settings are written. When the power fails in between, the state before is complete here.
  //   -> { undo(), finish() }, for a save that failed and for one that is stored
  const add = async ({
    before, after, changes, cause = null, isAnswer = false,
  }) => {
    const last = await present();
    const age = now() - Date.parse(last.at);
    const isTogether = isAnswer && last.isAnswer && age >= 0 && age < ANSWERS_TOGETHER_MS;
    const next = {
      id: last.id + 1, at: new Date(now()).toISOString(), changes, cause, secrets: [], isAnswer, values: after,
    };
    if (isTogether) {
      Object.assign(next, { at: last.at, changes: joinChanges(last.changes, changes), secrets: last.secrets });
    } else if (!isDeepStrictEqual(last.values, before)) {
      // An edit by hand, or something that the mirror chose by itself, belongs to the state in which it happened.
      await write({ ...last, values: before });
    }
    await write(next);
    return {
      undo: () => remove(next.id),
      finish: async () => {
        if (isTogether) await remove(last.id);
        await forgetOld();
      },
    };
  };

  // The power failed after a state was written and before the settings were. The mirror never had it, and the page sends its
  // save again. When the files were written after it, somebody put earlier settings back, and it stays.
  //   values, writtenAt  the settings as they are, and when one of their files was last written
  const forgetUnfinished = async (values, writtenAt) => {
    const [last, before] = await ids();
    if (before === undefined || (await fs.promises.stat(fileOf(last))).mtimeMs < writtenAt) return;
    const says = async (id) => isDeepStrictEqual((await read(id))?.values, values);
    if (!await says(last) && await says(before)) await remove(last);
  };

  // Keys were replaced or removed while this state was the present one.
  const noteSecrets = async (id, names, values) => {
    const state = await read(id) ?? { ...await present(), id };
    await write({ ...state, values: state.values ?? values, secrets: [...new Set([...state.secrets, ...names])] });
  };

  return {
    add, forgetUnfinished, list, newest, noteSecrets, present, read, readAll,
  };
};

module.exports = { MOST_STATES, createHistory };
