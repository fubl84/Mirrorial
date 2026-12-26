// The settings on the disk: config.json, household.json, calendar-sources.json and secrets.json, and the earlier states of
// them. Everything that changes a setting or a secret goes through commit(), one change after the other.
//
//   Stored = {
//     values    { [section]: value }, see settings/sections.js
//     secrets   { [name]: { value, address, user } }, see settings/secrets.js
//     tree      the files as they are, also with what no section knows
//   }
//
// config.json also holds what the display reads (settings/forDisplay.mjs). That part is only written, never read back.

const fs = require('fs-extra');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { normalizeContextRules } = require('../brief/rules');
const { normalizeHousehold } = require('../config/household');
const { normalizeCalendarSource } = require('../calendar/source');
const { parseFile, readJson, readJsonIfExists } = require('../runtime/files');
const { isObject } = require('../runtime/jsonStore');
const { createQueue } = require('../runtime/queue');
const { PublicError } = require('../security/errors');
const { describeChanges } = require('./changes');
const { removeUnfinished, writeOwn } = require('./files');
const { createHistory } = require('./history');
const { newProblems } = require('./schema');
const { calendarOf, outlineOf, readSecretsFile } = require('./secrets');
const {
  NAMES, SECTIONS, cutAll, pasteAll, revisionOf,
} = require('./sections');
const { withSpots } = require('./spots');
const { normalizeEventHintRules } = require('./version1');

const VERSION = 2;

const readText = (file) => fs.readFile(file, 'utf8').catch((error) => {
  if (error.code === 'ENOENT') return null;
  throw error;
});

const holds = (text, content) => {
  try {
    return isDeepStrictEqual(JSON.parse(text), JSON.parse(JSON.stringify(content)));
  } catch (error) {
    return false;
  }
};

// All of them or none. A file that would say the same is not touched, or the wall would load its layout again for nothing.
const writeTogether = async (files) => {
  const others = [];
  for (const [file, content] of files) {
    if (!holds(await readText(file), content)) others.push([file, `${JSON.stringify(content, null, 2)}\n`]);
  }
  await writeOwn(others);
};

// The household, the calendars and the rules have readers of their own, which repair more than the table of the sections.
const completed = (tree) => {
  const services = isObject(tree.services) ? tree.services : {};
  const context = isObject(services.context) ? services.context : {};
  const household = normalizeHousehold(tree.household);
  const calendarRoles = Object.fromEntries(Object.entries(household.calendarRoles).map(([id, role]) => [id, { mayLeave: false, ...role }]));
  return {
    ...tree,
    services: {
      ...services, context: { ...context, eventHintRules: normalizeEventHintRules(context.eventHintRules), rules: normalizeContextRules(context.rules) },
    },
    household: { ...household, calendarRoles },
    sources: (Array.isArray(tree.sources) ? tree.sources : []).filter(isObject).map(normalizeCalendarSource),
  };
};
// A state or a backup file from before a setting existed gets the usual value for it.
const valuesOf = (sections) => {
  const whole = Object.fromEntries(NAMES.map((name) => [name, SECTIONS[name].read(sections[name])]));
  return cutAll(completed(pasteAll({}, whole)));
};

// Where the display finds the backend belongs to the device. With the address of another mirror the wall would show that one's
// calendars, or nothing.
const forThisMirror = (sections, { system: { system: { backendUrl } } }) => (
  { ...sections, system: { ...sections.system, system: { ...sections.system.system, backendUrl } } }
);

const idsOf = ({ calendars }) => calendars.sources.map(({ id }) => id);

// A calendar that is gone leaves no number behind, neither its own nor the ones of an account with several calendars.
const withoutCalendars = (values, gone) => {
  const isGone = (number) => gone.some((id) => number === id || number.startsWith(`${id}:`));
  const keep = (numbers) => numbers.filter((number) => !isGone(number));
  const keepKeys = (table) => Object.fromEntries(Object.entries(table).filter(([number]) => !isGone(number)));
  const { people, brief, calendars } = values;
  const { context } = brief.services;
  return {
    ...values,
    people: {
      ...people,
      household: {
        ...people.household,
        members: people.household.members.map((member) => ({ ...member, calendarIds: keep(member.calendarIds) })),
        calendarRoles: keepKeys(people.household.calendarRoles),
      },
    },
    brief: {
      services: {
        ...brief.services,
        context: { ...context, briefIncludedCalendarIds: keep(context.briefIncludedCalendarIds), briefExcludedCalendarIds: keep(context.briefExcludedCalendarIds) },
      },
    },
    calendars: { ...calendars, services: { ...calendars.services, calendars: { colors: keepKeys(calendars.services.calendars.colors) } } },
  };
};

// Once a calendar has a role, the brief does not look at its old lists any more (brief/settings.js). They must not come back because the
// last calendar with a role is gone.
const withListsOver = (before, after) => {
  const rolesIn = ({ people }) => Object.keys(people.household.calendarRoles).length;
  if (!rolesIn(before) || rolesIn(after)) return after;
  const { services } = after.brief;
  return { ...after, brief: { services: { ...services, context: { ...services.context, briefCalendarMode: 'all' } } } };
};

// The brief has routes of its own for its rules.
const SAVED_BY_PAGE = NAMES.filter((name) => name !== 'rules');

const shapeProblems = (sent) => {
  if (!isObject(sent)) return [{ path: '', code: 'wrong_type' }];
  return Object.entries(sent).flatMap(([name, part]) => {
    if (!SAVED_BY_PAGE.includes(name)) return [{ path: `/${name}`, code: 'unknown' }];
    return isObject(part) && typeof part.revision === 'string' && isObject(part.value) ? [] : [{ path: `/${name}`, code: 'wrong_type' }];
  });
};

//   carryOver        () -> Promise, turns the files of an older version into those of this one
//   loadForDisplay   () -> Promise of forDisplay(), see settings/forDisplay.mjs
const createSettings = ({
  paths, ensureRuntimePaths, readGeocodeCache, writeGeocodeCache, carryOver, loadForDisplay, now = () => Date.now(),
}) => {
  const inTurn = createQueue();
  const history = createHistory({ dir: paths.history, now });

  // A new mirror starts with the example, and the files of an older version are carried over. Also while the backend runs:
  // somebody can put back an old file by hand.
  const readConfigFile = async () => {
    if (!await fs.pathExists(paths.config)) await writeOwn([[paths.config, await fs.readFile(paths.configExample)]]);
    const config = await readJson(paths.config);
    if (config?.version === VERSION) return config;
    await carryOver();
    return readJson(paths.config);
  };

  // Only for work that has its turn: in the middle of a save the files do not fit together.
  const read = async () => {
    const config = await readConfigFile();
    const [household, list, secrets] = await Promise.all([
      readJsonIfExists(paths.household, {}), readJsonIfExists(paths.calendarSources, {}), readJsonIfExists(paths.secrets, {}),
    ]);
    const tree = completed({ ...config, household, sources: list?.sources });
    return { tree, values: cutAll(tree), secrets: readSecretsFile(secrets) };
  };

  const withDisplay = async (config, { homeAssistant }) => {
    const { gridLayouts, gridLayout, shown } = (await loadForDisplay())(config, { homeAssistant });
    return { ...config, version: VERSION, gridLayouts, gridLayout, shown };
  };

  const write = async (stored, { values, secrets }) => {
    const { household, sources, ...config } = pasteAll(stored.tree, values);
    const isOther = (part) => !isDeepStrictEqual(values[part], stored.values[part]);
    await ensureRuntimePaths();
    await writeTogether([
      ...(isOther('people') ? [[paths.household, household]] : []),
      ...(isOther('calendars') ? [[paths.calendarSources, { sources }]] : []),
      ...(isDeepStrictEqual(secrets, stored.secrets) ? [] : [[paths.secrets, { version: VERSION, secrets }]]),
      [paths.config, await withDisplay(config, secrets)], // last: the display looks at it
    ]);
  };

  // The names of Google calendars are only in the cache of the last read.
  const calendarNames = async ({ sources }) => {
    const { calendars = [] } = await readJsonIfExists(paths.calendarCache, {}).catch(() => ({}));
    return new Map([...calendars, ...sources].filter(isObject).map(({ id, summary, name }) => [id, name || summary || '']));
  };

  const listChanges = async (before, after) => {
    const [old, next] = [before, after].map((values) => pasteAll({}, values));
    const changes = describeChanges(old, next);
    if (!changes.some(({ path }) => /^\/(household\/calendarRoles|services\/calendars)\//.test(path))) return changes;
    const names = await calendarNames(next);
    return describeChanges(old, next, (number) => names.get(number) ?? names.get(number.split(':')[0]) ?? '');
  };

  // The link and the password of a calendar that is gone stay as long as somebody can go back to it.
  const forgetOldCalendars = async () => {
    const stored = await read();
    const spare = Object.keys(stored.secrets).filter((name) => calendarOf(name) && !idsOf(stored.values).includes(calendarOf(name)));
    if (!spare.length) return;
    const inHistory = new Set((await history.readAll(({ values }) => idsOf(values))).flat());
    const gone = spare.filter((name) => !inHistory.has(calendarOf(name)));
    if (gone.length) {
      await write(stored, { ...stored, secrets: Object.fromEntries(Object.entries(stored.secrets).filter(([name]) => !gone.includes(name))) });
    }
  };

  // The only way to change something.
  //   change     (Stored) -> { values?, secrets?, cause? } with what is new, or { stop } to leave everything as it is. For cause see
  //              settings/history.js
  //   isAnswer   it is an answer or a rule of the brief. Several of them make one state
  //   isQuiet    the mirror chose it by itself. It makes no state
  //   -> { changed: [section], values, secrets, newest } or { stop }
  const commit = (change, { isAnswer = false, isQuiet = false } = {}) => inTurn(async () => {
    const stored = await read();
    const { stop, values: newValues, secrets = stored.secrets, cause } = await change(stored);
    if (stop) return { stop };
    const values = { ...stored.values, ...newValues };
    const changed = NAMES.filter((name) => !isDeepStrictEqual(values[name], stored.values[name]));
    const lost = Object.keys(stored.secrets).filter((name) => !isDeepStrictEqual(secrets[name], stored.secrets[name]));
    const isState = changed.length > 0 && !isQuiet;

    const { id: before } = await history.present();
    const state = isState
      ? await history.add({
        before: stored.values, after: values, changes: await listChanges(stored.values, values), cause, isAnswer,
      })
      : null;
    try {
      await write(stored, { values, secrets });
    } catch (error) {
      await state?.undo();
      throw error;
    }
    // It is stored. What is left to do must not make it look like a save that failed.
    try {
      if (lost.length) await history.noteSecrets(before, lost, stored.values);
      if (isState) {
        await state.finish();
        await forgetOldCalendars();
      }
    } catch (error) {
      console.error(`[settings] The earlier states could not be tidied up: ${error.message}`);
    }
    return { changed, values, secrets, newest: (await history.present()).id };
  });

  const outline = (values, names) => Object.fromEntries(names.map((name) => [name, { revision: revisionOf(values[name]), value: values[name] }]));

  // What a page sends: { [section]: { revision, value } }. All of it is stored or nothing.
  //   -> { status, answer, changed }
  const save = async (sent) => {
    const problems = shapeProblems(sent);
    if (problems.length) return { status: 422, answer: problems, changed: [] };
    const names = Object.keys(sent);
    const refusal = async ({ values }) => {
      if (names.some((name) => sent[name].revision !== revisionOf(values[name]))) {
        return { status: 409, answer: { sections: outline(values, names), newest: (await history.present()).id }, changed: [] };
      }
      const found = names.flatMap((name) => newProblems(SECTIONS[name], sent[name].value, values[name]));
      return found.length ? { status: 422, answer: found, changed: [] } : null;
    };

    // The map is asked before it is this save's turn: that can take a while, and nobody else should wait for it.
    const stored = await inTurn(read);
    const refused = await refusal(stored);
    if (refused) return refused;
    const values = Object.fromEntries(names.map((name) => [name, sent[name].value]));
    if (values.people) {
      const { household } = values.people;
      const { privacyMode } = (values.brief ?? stored.values.brief).services.llm;
      values.people = { ...values.people, household: await withSpots(household, stored.values.people.household, { privacyMode, readGeocodeCache, writeGeocodeCache }) };
    }

    const result = await commit(async (present) => {
      const stop = await refusal(present);
      if (stop) return { stop };
      const next = { ...present.values, ...values };
      const gone = idsOf(present.values).filter((id) => !idsOf(next).includes(id));
      return { values: withListsOver(present.values, gone.length ? withoutCalendars(next, gone) : next) };
    });
    if (result.stop) return result.stop;
    // A calendar that is gone takes something out of other sections too. The page has to know them for its next save.
    const sections = outline(result.values, NAMES.filter((name) => names.includes(name) || result.changed.includes(name)));
    return { status: 200, answer: { sections, newest: result.newest }, changed: result.changed };
  };

  // The number of the present state.
  const readNewest = async () => (await history.present()).id;

  //   -> { newest, states }
  const listStates = async () => {
    const states = await history.list();
    return { newest: states[0].id, states };
  };

  // Another complete state takes the place of the present one. `newest` is the number of the state that the page took for the
  // present one: what somebody else saved in the meantime must not go unseen. When all of it is there already nothing can get
  // lost. Then the answer to the same question was lost on its way, or two people have pressed at the same moment.
  //   readWanted  (Stored) -> Promise of { sections, secrets?, cause }, or of null when it is not there any more
  const replaceAll = async (newest, readWanted) => {
    let changedSecrets = [];
    let isThere = false;
    const result = await commit(async (stored) => {
      const wanted = await readWanted(stored);
      const { sections = {}, secrets = {}, cause } = wanted ?? {};
      const values = valuesOf(sections);
      changedSecrets = Object.keys(secrets).filter((name) => !isDeepStrictEqual(secrets[name], stored.secrets[name]));
      if ((await history.present()).id !== newest) {
        isThere = Boolean(wanted) && !changedSecrets.length && isDeepStrictEqual(values, stored.values);
        if (!isThere) return { stop: { status: 409, answer: await listStates(), changed: [] } };
        changedSecrets = Object.keys(secrets);
      }
      if (!wanted) throw new PublicError('This state is not there any more.', 404, 'no_such_state');
      return { values, secrets: { ...stored.secrets, ...secrets }, cause };
    });
    if (result.stop) return result.stop;
    const { values, changed, secrets, newest: id } = result;
    return { status: 200, answer: { sections: outline(values, isThere ? NAMES : changed), newest: id }, changed, changedSecrets, secrets };
  };

  // Back to an earlier state.
  const restore = (id, newest) => replaceAll(newest, async () => {
    const state = await history.read(id);
    return state && { sections: state.values, cause: { kind: 'restore', at: state.at } };
  });

  // What is in a backup file, as unpack() gives it. Its keys take the place of the stored ones, and the others stay.
  const load = async ({ madeAt, sections, secrets }, newest) => {
    const loaded = await replaceAll(newest, async ({ values }) => (
      { sections: forThisMirror(sections, values), secrets: secrets ?? {}, cause: { kind: 'backup', at: madeAt } }
    ));
    if (loaded.status !== 200) return loaded;
    const outlines = Object.fromEntries(loaded.changedSecrets.map((name) => [name, outlineOf(name, loaded.secrets[name])]));
    return { ...loaded, answer: { ...loaded.answer, secrets: outlines } };
  };

  //   -> { newest, changes, secrets: { [name]: 'new' | 'replaced' | 'same' } }
  const compare = ({ sections, secrets }) => inTurn(async () => {
    const stored = await read();
    const fateOf = ([name, secret]) => {
      if (!stored.secrets[name]) return [name, 'new'];
      return [name, isDeepStrictEqual(secret, stored.secrets[name]) ? 'same' : 'replaced'];
    };
    return {
      newest: (await history.present()).id,
      changes: await listChanges(stored.values, valuesOf(forThisMirror(sections, stored.values))),
      secrets: Object.fromEntries(Object.entries(secrets ?? {}).map(fateOf)),
    };
  });

  // "Show it now" of the festive days and the times of day. It ends by itself, so it is no setting.
  //   change  (section mirror) -> { festive } with its `tryOut` (config/festive.js), or { scenes } with its `now` (config/scenesHttp.js)
  const showNow = (change) => inTurn(async () => {
    const stored = await read();
    const shown = change(stored.values.mirror);
    await write({ ...stored, tree: { ...stored.tree, ...shown } }, stored);
    return shown;
  });

  // After a power cut or on a worn memory card a file can be there and say nothing. One of them must not keep the whole mirror
  // dark: it becomes again what the newest state says, and the damaged one stays beside it.
  const repair = async () => {
    const files = [paths.config, paths.secrets, paths.household, paths.calendarSources];
    const texts = new Map(await Promise.all(files.map(async (file) => [file, await readText(file)])));
    const contentOf = (file) => {
      try { return parseFile(texts.get(file) ?? '', file); } catch (error) { return null; }
    };
    const damaged = files.filter((file) => texts.get(file) !== null && !isObject(contentOf(file)));
    if (!damaged.length) return;
    // The files of an older version are not for the states of this one. Carrying them over says what is wrong with them.
    const sound = [paths.config, paths.secrets].find((file) => texts.get(file) !== null && !damaged.includes(file));
    if (sound && contentOf(sound).version !== VERSION) return;

    const state = await history.newest();
    const { household, sources, ...config } = state ? pasteAll({}, valuesOf(state.values)) : {};
    const secrets = readSecretsFile(contentOf(paths.secrets));
    const contents = {
      [paths.secrets]: { version: VERSION, secrets },
      ...(state && {
        [paths.config]: await withDisplay(config, secrets), [paths.household]: household, [paths.calendarSources]: { sources },
      }),
    };
    const lost = damaged.find((file) => !contents[file]);
    if (lost) throw new Error(`${path.basename(lost)} is damaged and cannot be read, and there is no earlier state of it.`);
    const day = new Date(now()).toISOString().slice(0, 19).replaceAll(':', '-');
    for (const file of damaged) {
      await writeOwn([[`${file}.damaged-${day}`, texts.get(file)]]);
      console.error(`[settings] ${path.basename(file)} was damaged and is kept as ${path.basename(file)}.damaged-${day}. ${file === paths.secrets ? 'The keys and links have to be entered again.' : 'The mirror goes on with the last saved state of it.'}`);
    }
    await writeTogether(damaged.map((file) => [file, contents[file]]));
  };

  // Once, before anybody asks for the settings. Later a damaged file can be one that somebody is just writing.
  const start = () => inTurn(async () => {
    await removeUnfinished(paths);
    await repair();
    const { values } = await read();
    const times = [paths.config, paths.household, paths.calendarSources].map((file) => fs.stat(file).then(({ mtimeMs }) => mtimeMs, () => 0));
    await history.forgetUnfinished(values, Math.max(...await Promise.all(times)));
  });

  return {
    commit, compare, listStates, load, outline, read: () => inTurn(read), readNewest, restore, save, showNow, start,
  };
};

module.exports = { VERSION, createSettings, idsOf };
