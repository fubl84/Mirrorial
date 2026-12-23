// Has the model read the entries that software alone cannot read to the end (see reading.js), and remembers what it said.
// The card never waits for this and is complete without it.
//
//   createReader({ generateJson, store, now, log })
//     generateJson  from ../llm
//     store         { read() -> object | null, write(object) -> Promise }
//
//   setup = { llm, apiKey, household, members, locale, timeZone }
//     llm      services.llm of config.json
//     members  from membersOf()
//
// In the file:
//   readings  { [key of the content]: { ...Reading, usedAt } }. A restart asks nothing again
//   model     { day, asked, answeredAt, failures, waitUntil, failedWith, error }

const { createHash } = require('node:crypto');
const { resolveLlmTimeoutMs } = require('../settings/version1');
const { fromHttpError } = require('../live/errors');
const { describeLlmError } = require('../llm/diagnostics');
const { LLM_PROVIDER_INFO } = require('../llm/models');
const { isObject, recordsIn } = require('../runtime/jsonStore');
const { formatLocalTime, getLocalDateKey } = require('../time/zone');
const { wallTime } = require('./entries');
const { checkLlmPreconditions, fieldsForModel } = require('./gate');
const { createMask, isReadable, staysInHouse } = require('./privacy');
const { CHECKS, SCHEMA, SYSTEM, buildReadingRequest, readAnswer } = require('./reading');
const { fold } = require('./text');
const { calendarOf } = require('./who');

const MIN = 60000;
const DAY = 24 * 60 * MIN;
const READ_WITHIN = 8 * DAY;
const MOST_PER_CALL = 20;
const WAITS = [15 * MIN, 60 * MIN, DAY];
// An entry that changes with every sync must not cost money all day.
const DAILY_CAP = 400;
const KEEP_UNUSED = 60 * DAY;
const MOST_KEPT = 500;
const LONGEST_TEXT = 2000; // characters

const ID = 'model';

const hashOf = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24);
const QUESTION = hashOf([CHECKS, SYSTEM, SCHEMA]);

const areTexts = (value) => Array.isArray(value) && value.every((text) => typeof text === 'string');
const isReading = ({ bring, meet, who, usedAt }) => areTexts(bring) && areTexts(who) && (meet === null || typeof meet === 'string') && Number.isFinite(usedAt);

// Half a name or half a phone number would not be recognised, so a long text ends with a whole word.
const shorten = (text = '') => (text.length > LONGEST_TEXT ? text.slice(0, LONGEST_TEXT).replace(/[\d\s/()+–-]*\S*$/, '') : text);

// What of an event the settings allow to be read.
const textsOf = ({ title, description, location }, { llm }) => {
  const all = { title, notes: shorten(description), location: shorten(location) };
  return Object.fromEntries(fieldsForModel(llm).map((field) => [field, all[field]]));
};

const kindOf = (error) => {
  if (error.message === 'no_api_key') return 'auth';
  if (error.providerPayload !== undefined) return 'format';
  return error.response?.status === 404 ? 'not_found' : fromHttpError(error).kind;
};

// Asked for by the button "Test now". Invented, like everything that leaves the house for a test.
const exampleFor = (day, timeZone) => ({
  title: 'Wandertag 3b', description: 'Treffpunkt 7:45 Uhr am Nordeingang. Bitte Regenkleidung und Lunchpaket einpacken!', location: '', isAllDay: false,
  start: new Date(wallTime(day, '08:15', timeZone)).toISOString(), end: new Date(wallTime(day, '13:00', timeZone)).toISOString(),
});

const createReader = ({ generateJson, store, now, log }) => {
  const stored = store.read();
  let readings = Object.fromEntries(Object.entries(recordsIn(stored?.readings)).filter(([, reading]) => isReading(reading)));
  let model = isObject(stored?.model) ? stored.model : {};
  // Key -> how often it was in a question whose answer was of no use. One note that a model refuses must not keep it from
  // the others for ever, and anybody who sends an invitation can write such a note.
  const suspects = new Map();

  const save = () => {
    const kept = Object.entries(readings).filter(([, { usedAt }]) => usedAt > now() - KEEP_UNUSED).sort(([, a], [, b]) => b.usedAt - a.usedAt).slice(0, MOST_KEPT);
    readings = Object.fromEntries(kept);
    return store.write({ readings, model }).catch((error) => log(`[brief] could not keep the readings: ${error.message}`));
  };

  // The same content is read once, however often it repeats. What the model does not get to see does not count.
  const keyOf = (event, setup) => hashOf([
    QUESTION, setup.llm.provider, setup.llm.model, setup.members.map(({ id, name, nickname, child, isPrivate }) => [id, name, nickname, child, isPrivate]),
    event.isAllDay || formatLocalTime(Date.parse(event.start), setup.timeZone), textsOf(event, setup),
  ]);

  const mayBeSent = (event, { household }) => isReadable(calendarOf(event.calendarId, household, event.calendarSummary));

  // Event id -> what is known about it.
  const known = (events, setup) => {
    if (!fieldsForModel(setup.llm).length) return new Map();
    const found = events.filter((event) => mayBeSent(event, setup)).map((event) => [event.id, readings[keyOf(event, setup)]]).filter(([, reading]) => reading);
    if (found.some(([, { usedAt }]) => usedAt < now() - DAY)) {
      found.forEach(([, reading]) => { reading.usedAt = now(); });
      save();
    }
    return new Map(found);
  };

  // ---- asking ----

  const askedToday = ({ timeZone }) => (model.day === getLocalDateKey(now(), timeZone) && Number(model.asked)) || 0;
  const markOf = ({ llm: { provider, model: name, baseUrl }, apiKey }) => hashOf([provider, name, baseUrl, apiKey]);
  // Other settings are worth a try at once.
  const isWaiting = (setup) => now() < (model.waitUntil ?? 0) && model.failedWith === markOf(setup);
  const mayAsk = (setup) => checkLlmPreconditions({ llmConfig: setup.llm, apiKey: setup.apiKey }) === null
    && !isWaiting(setup) && askedToday(setup) < DAILY_CAP;

  // The entries that the model should read: soon, on the way to the card, and with notes or with nobody it is about.
  const unread = ({ events, entries, ...setup }) => {
    // One invitation in two calendars has the same id twice.
    const withId = new Map();
    events.forEach((event) => withId.set(event.id, [...(withId.get(event.id) || []), event]));
    // What stands in a calendar of work that stays in the house as well stays there too, wherever the copy is.
    const contentOf = ({ title, start }) => `${Date.parse(start)} ${fold(title)}`;
    const staying = new Set(events.filter((event) => staysInHouse(calendarOf(event.calendarId, setup.household, event.calendarSummary))).map(contentOf));
    const hasNotes = (event) => Boolean(textsOf(event, setup).notes?.trim());
    const isWorthIt = (entry) => entry.label && !entry.hide && !entry.cancelled && !entry.nobody && !['info', 'ignore'].includes(entry.role)
      && entry.end > now() && entry.start < now() + READ_WITHIN;
    const byKey = new Map();
    entries.filter(isWorthIt).forEach((entry) => entry.ids.flatMap((id) => withId.get(id) || []).forEach((event) => {
      const { role } = calendarOf(event.calendarId, setup.household, event.calendarSummary);
      if (!mayBeSent(event, setup) || staying.has(contentOf(event)) || !(hasNotes(event) || (role === 'shared' && !entry.about.length && entry.kind.value !== 'bins'))) return;
      const key = keyOf(event, setup);
      if (!readings[key] && !byKey.has(key)) byKey.set(key, event);
    }));
    const fresh = [...byKey].filter(([key]) => !suspects.has(key));
    if (fresh.length) return fresh.slice(0, MOST_PER_CALL);
    return [...byKey].sort(([a], [b]) => suspects.get(a) - suspects.get(b)).slice(0, 1);
  };

  // One question to the model -> a reading per event.
  //   others  events that are not sent. They only tell who else is a name
  const ask = async (events, setup, others = []) => {
    const { llm, apiKey, household, members, locale, timeZone } = setup;
    const mask = createMask(members, [...others, ...events].flatMap(({ title, description }) => [title, shorten(description)]));
    const entries = events.map((event) => ({ event, sent: mask(textsOf(event, setup)), owners: calendarOf(event.calendarId, household).owners }));
    model = { ...model, day: getLocalDateKey(now(), timeZone), asked: askedToday(setup) + events.length };
    try {
      const { text } = await generateJson({
        ...buildReadingRequest(entries, { members, locale, timeZone, now: now() }),
        provider: llm.provider, model: llm.model, baseUrl: llm.baseUrl, apiKey, timeoutMs: resolveLlmTimeoutMs(llm),
        maxAttempts: 1, // the waits below are the second attempt
      });
      const answer = readAnswer(text, entries, { members, timeZone });
      model = { day: model.day, asked: model.asked, answeredAt: now(), answeredWith: markOf(setup) };
      return answer;
    } catch (error) {
      const failures = (model.failures ?? 0) + 1;
      model = {
        ...model, failures, waitUntil: now() + WAITS[Math.min(failures, WAITS.length) - 1], failedWith: markOf(setup), error: { kind: kindOf(error), at: now() },
      };
      log(`[brief] ${llm.model}: ${describeLlmError(error)}`);
      throw error;
    }
  };

  // Asks once, for the next entries that nobody has read yet. -> true when there is something new. Never fails.
  //   entries  of the brief, soonest first
  const read = async ({ events, entries, ...setup }) => {
    const wanted = mayAsk(setup) ? unread({ events, entries, ...setup }) : [];
    if (!wanted.length) return false;
    const answer = await ask(wanted.map(([, event]) => event), setup, events).catch(() => null);
    if (!answer && model.error.kind === 'format') wanted.forEach(([key]) => suspects.set(key, (suspects.get(key) ?? 0) + 1));
    answer?.forEach((reading, index) => { readings[wanted[index][0]] = { ...reading, usedAt: now() }; });
    await save();
    return answer !== null;
  };

  // ---- for the admin, in the shape of the live sources ----

  const isUsed = ({ llm }) => fieldsForModel(llm).length > 0;

  const stateOf = (setup) => {
    if (isWaiting(setup)) return model.error?.kind === 'auth' ? 'key_refused' : 'waiting';
    if (askedToday(setup) >= DAILY_CAP) return 'daily_limit';
    return model.answeredAt ? 'works' : 'not_asked';
  };

  // Another model or another key has not answered yet, and it has not failed either. Older files do not say who it was.
  const isOf = (mark, setup) => !mark || mark === markOf(setup);

  // null: the settings say that no model reads anything. callsToday counts entries.
  const source = (setup) => {
    if (!isUsed(setup)) return null;
    const { label, url = null } = LLM_PROVIDER_INFO[setup.llm.provider] ?? LLM_PROVIDER_INFO.openai;
    return {
      id: ID,
      kinds: ['readings'],
      attribution: { text: `${setup.llm.model} (${label})`, url },
      key: setup.apiKey ? 'set' : (setup.llm.provider === 'custom' ? 'none' : 'missing'),
      state: stateOf(setup),
      lastAnswerAt: isOf(model.answeredWith, setup) ? model.answeredAt ?? null : null,
      nextPollAt: isWaiting(setup) ? model.waitUntil : null,
      error: isOf(model.failedWith, setup) ? model.error ?? null : null,
      callsToday: askedToday(setup),
      dailyCap: DAILY_CAP,
    };
  };

  // "Test now": an invented entry. An answer also ends a wait.
  const test = async (setup) => {
    if (!isUsed(setup)) return null;
    const result = await ask([exampleFor(getLocalDateKey(now(), setup.timeZone), setup.timeZone)], { ...setup, members: [] }).then(
      ([reading]) => ({ works: true, error: null, answer: { status: 'live', approximate: false, value: reading } }),
      () => ({ works: false, error: model.error.kind, answer: null }),
    );
    await save();
    return result;
  };

  return { known, read, source, test };
};

module.exports = { ID, createReader };
