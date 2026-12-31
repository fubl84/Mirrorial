// The brief while the server runs: the only module of the brief that has a state.
//
//   build    reads calendar, settings and household from disk and works out the entries. After each sync, after a change
//            of the settings and every 15 minutes. Then, behind its back, it looks up places and asks the live sources.
//   poll     once a minute the live sources that are due.
//   read     after a build a language model reads what software cannot, if the settings allow it. What is new in its answer
//            leads to one more build.
//   serve    puts the card together from memory. It never waits for a build, for a disk or for the network.

const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { createCoalescedRunner } = require('../runtime/coalesce');
const { createJsonStore } = require('../runtime/jsonStore');
const { PublicError } = require('../security/errors');
const { addDaysToKey, getEventDayKey, getLocalDateKey } = require('../time/zone');
const { eventsOfSource } = require('../calendar/merge');
const { MAX_REMIND, isTooLongToRemind, normalizeEntryRule } = require('../config/entryRule');
const { createHttp, createProviders } = require('../live');
const { createPlaces } = require('../live/places');
const { searchPlaces } = require('../live/placeSearch');
const { createPoller } = require('../live/poller');
const llm = require('../llm/providers');
const { loadBinRules, nextBins, withBinsByHand } = require('./bins');
const { nextBirthdays } = require('./birthdays');
const { composeCard } = require('./card');
const { readEntries, wallTime } = require('./entries');
const { applyRules, parseAnswer, removeKeyword, removeRule, upsertRule } = require('./entryRules');
const { evidenceOf } = require('./evidence');
const { buildQuestions } = require('./questions');
const { splitByLeaving } = require('./leaving');
const { ID: MODEL, createReader } = require('./reader');
const { planLookups } = require('./routes');
const { readSeen, updateJourneys, updateSeen } = require('./seen');
const { localeOf, readSettings } = require('./settings');
const { workDays } = require('./spans');
const { askForSpots, knownSpots, withKnownHome } = require('./spots');
const { calendarOf, membersOf } = require('./who');

const MIN = 60000;
const DAY = 24 * 60 * MIN;
const BUILD_EVERY = 15 * MIN;
const CARD_VALID = 20 * 1000;
const LIVE_LOOK = 10 * MIN; // a look further away from now shows the plan
const RULE_HITS_WITHIN = 14 * DAY;
const LOOKS_AT_ENTRIES = 3;

// When the calendars were read for the last time, 0 = one of them never. The oldest one counts, because its entries are part
// of the card.
const readAtOf = ({ sources = [] }) => {
  const times = sources.filter(({ lastSuccessAt, status }) => lastSuccessAt || status === 'error').map(({ lastSuccessAt }) => Date.parse(lastSuccessAt) || 0);
  return times.length ? Math.min(...times) : null;
};

//   paths            { seen, live, places, readings }: the files of the brief
//   load...          read calendar cache, config.json, household.json and secrets.json, each -> Promise
//   changeConfig, changeHousehold   (change: old -> new) -> Promise, writes the file
//   readNewest       () -> Promise of the number of the present state of the settings, for the undo of the page
//   readAir          () -> Promise of what is raised in the air, see air/http.js
//   http             of the live sources, generateJson: of the language model
//   log              (text) -> void
const createBriefService = ({
  paths, now = () => Date.now(), loadCalendar, loadConfig, loadHousehold, loadSecrets, changeConfig, changeHousehold, readNewest = async () => null, readAir = async () => [], http = createHttp(), generateJson = llm.generateJson, log = console.log,
}) => {
  let state = null; // what the last build read
  let builtAt = 0;
  let air = []; // it is asked for behind the back of a build, like the live values
  let keys = { secrets: {}, services: {} };
  const cards = new Map(); // locale -> { at, answer }

  const complain = (what) => (error) => log(`[brief] ${what}: ${error.message}`);
  const seenStore = createJsonStore(paths.seen);
  let seen = readSeen(seenStore.read());
  const remember = (more) => {
    seen = { ...seen, ...more };
    return seenStore.write(seen).catch(complain('could not write what was seen'));
  };

  const places = createPlaces({ http, store: createJsonStore(paths.places), now });
  const poller = createPoller({
    providers: createProviders({ http, secrets: () => keys.secrets, services: () => keys.services }),
    store: createJsonStore(paths.live),
    now,
    timeZone: () => state.settings.timeZone,
    log,
  });

  const reader = createReader({ generateJson, store: createJsonStore(paths.readings), now, log });

  // ---- build ----

  const readAt = (at, { events, settings, moved, readings }) => readEntries({
    events, household: settings.household, rules: settings.rules, readings, moved, routineIsSingle: settings.routineIsSingle, timeZone: settings.timeZone, now: at,
  });

  // Whether an entry has moved is decided by two reads of the calendar that agree. So each read counts once, also after a
  // restart, and what a source that failed delivered earlier is no new read.
  const noteReading = async (calendar, settings) => {
    if (!calendar.syncedAt || calendar.syncedAt === seen.readAt) return;
    const { events, sources = [] } = calendar;
    const old = new Set(sources.filter(({ stale }) => stale).flatMap(({ id }) => eventsOfSource(events, id)).map(({ id }) => id));
    const today = getLocalDateKey(now(), settings.timeZone);
    const working = workDays(readAt(now(), { events, settings }), [today, addDaysToKey(today, 1)]);
    const { seen: starts, moved } = updateSeen(seen, events.filter(({ id }) => !old.has(id)), working, now());
    const stillMoved = Object.entries(seen.moved).filter(([id]) => old.has(id));
    await remember({ ...starts, moved: Object.fromEntries([...stillMoved, ...moved]), readAt: calendar.syncedAt });
  };

  const spotInput = () => ({ entries: state.asked, household: state.household, privacyMode: state.settings.privacyMode, now: now() });

  // Everything that depends on known places.
  const plan = () => {
    const { settings, silent } = state;
    state.household = withKnownHome(places, settings);
    poller.setLookups(planLookups({ ...spotInput(), silent, places: knownSpots(places, spotInput()) }));
    cards.clear();
  };

  const poll = async () => {
    await poller.tick().catch(complain('could not keep the live values'));
    const journeys = updateJourneys(seen.journeys, state.entries, poller.values(), now());
    if (!isDeepStrictEqual(journeys, seen.journeys)) await remember({ journeys });
  };

  const lookAround = createCoalescedRunner(async () => {
    await askForSpots(places, spotInput, complain('could not keep a place'));
    plan();
    await poll();
    air = await readAir().catch(() => []); // who asks has written down why
    cards.clear();
  }, { onError: complain('could not look around') });

  const forReader = ({ config, settings: { household, locale, timeZone }, apiKey }) => ({
    llm: config.services.llm, apiKey, household, members: membersOf(household, now(), timeZone), locale, timeZone,
  });

  const readAhead = createCoalescedRunner(async () => {
    if (await reader.read({ ...forReader(state), events: state.events, entries: state.entries })) build('readings');
  }, { onError: complain('could not read the entries') });

  const builds = createCoalescedRunner(async () => {
    const [calendar, config, household, secrets, binRules] = await Promise.all([
      loadCalendar(), loadConfig(), loadHousehold(), loadSecrets().catch((error) => { complain('no keys')(error); return {}; }), loadBinRules(),
    ]);
    keys = { secrets, services: config.services };
    const { calendars = [] } = calendar;
    const calendarIds = [...new Set([...calendars.map(({ id }) => id), ...calendar.events.map(({ calendarId }) => calendarId)])];
    const settings = readSettings({ config, household, calendarIds });
    await noteReading(calendar, settings);
    const events = withBinsByHand(calendar.events, settings, { now: now(), rules: binRules });
    const from = { config, settings, binRules, events, apiKey: secrets.llm?.apiKey ?? '', moved: new Map(Object.entries(seen.moved)) };
    from.readings = reader.known(events, forReader(from));
    const entries = readAt(now(), from);
    const leaving = splitByLeaving({ entries, events, household: settings.household, read: (open) => readAt(now(), { ...from, events: open }) });
    state = { ...from, entries, ...leaving, calendarReadAt: readAtOf(calendar) };
    builtAt = now();
    plan();
    lookAround.trigger();
    readAhead.trigger();
  });

  // Never fails: without a new state the old one stays.
  let newestBuild = null;
  const build = (reason) => {
    newestBuild = builds.request().catch(complain(`could not build (${reason})`));
    return newestBuild;
  };

  const ready = async () => {
    if (!state) await build('first request');
    if (!state) throw new PublicError('The calendar or the settings could not be read. See the backend log.', 503, 'brief_unread');
    return state;
  };
  // For the page: somebody has just saved something there and wants to see what comes of it. The display never waits.
  const readyForPage = async () => {
    await newestBuild;
    return ready();
  };

  // ---- serve ----

  const look = (from, at, locale = from.settings.locale) => {
    const { settings, household } = from;
    const isNow = Math.abs(at - now()) <= LIVE_LOOK;
    const entries = isNow ? from.entries : readAt(at, from);
    const live = isNow ? poller.values() : {};
    const result = composeCard({
      entries,
      household,
      live,
      journeys: seen.journeys,
      lastWeek: seen.workDayEnds,
      calendarReadAt: isNow ? from.calendarReadAt : null,
      air: isNow ? air : [],
      maxLines: settings.maxLines,
      isOff: settings.isOff,
      now: at,
      timeZone: settings.timeZone,
      locale,
    });
    return { ...result, entries, live };
  };

  // -> { card, birthdays, bins }
  const card = async (asked) => {
    const { settings, household } = await ready();
    const locale = localeOf(asked, settings.locale);
    const at = now();
    const kept = cards.get(locale);
    if (kept && at >= kept.at && at - kept.at < CARD_VALID) return kept.answer;
    const answer = {
      card: look(state, at, locale).card,
      birthdays: nextBirthdays(household, { now: at, timeZone: settings.timeZone }),
      bins: nextBins(state.entries, household, { now: at, timeZone: settings.timeZone, rules: state.binRules }),
    };
    cards.set(locale, { at, answer });
    return answer;
  };

  // ---- admin ----

  const calendarNameOf = (id) => state.events.find((event) => event.id === id)?.calendarSummary || '';
  const calendarIdOf = (id) => state.events.find((event) => event.id === id)?.calendarId || '';
  const isUnasked = (id) => state.settings.privacyMode !== 'local-only' && state.silent.some((entry) => entry.id === id);

  const explain = async ({ at = now(), locale }) => {
    const { settings: { timeZone, locale: ownLocale } } = await readyForPage();
    const { card: shown, left, basis, entries, live } = look(state, at, localeOf(locale, ownLocale));
    const today = getLocalDateKey(at, timeZone);
    const isSoon = (entry) => getLocalDateKey(entry.end - 1, timeZone) >= today && getLocalDateKey(entry.start, timeZone) <= addDaysToKey(today, 1);
    return {
      card: shown,
      lines: basis.map((line) => ({ key: line.key, evidence: evidenceOf(line, { entries, live, calendarNameOf, calendarIdOf, isUnasked, timeZone }) })),
      left: left
        .map(({ entryId, title, why, actAt }) => {
          const entry = entries.find(({ id }) => id === entryId);
          return { entry, title, why, start: entry ? entry.start : actAt };
        })
        .filter(({ entry }) => !entry || isSoon(entry))
        .sort((a, b) => a.start - b.start)
        .map(({ entry, title, why, start }) => ({ entryId: entry?.id ?? null, title, start: entry?.allDay ? entry.day : new Date(start).toISOString(), why })),
    };
  };

  // Worked out when somebody looks, because it takes many cards.
  const questions = async () => {
    const { settings, events, entries, readings: read } = await readyForPage();
    const { household, rules, isOff, routineIsSingle, timeZone } = settings;
    const known = new Set(entries.flatMap(({ ids }) => ids));
    state.questions ??= buildQuestions({ events: events.filter(({ id }) => known.has(id)), household, rules, readings: read, isOff, routineIsSingle, now: now(), timeZone });
    // For the words of the page: whom it is about already, who can be the answer, and the title without the names around it.
    const members = membersOf(household, now(), timeZone).filter((member) => !member.isPrivate);
    return (await state.questions).map((question) => {
      const { about, label } = entries.find(({ ids }) => ids.includes(question.eventId));
      const people = members.filter((member) => !about.length || !member.child);
      return { ...question, label, about: about.map(({ id }) => id), people: people.map(({ id }) => id) };
    });
  };

  const eventsHitBy = (rule, { settings: { household }, events }) => {
    const isAhead = ({ start, end }) => Date.parse(end) > now() && Date.parse(start) < now() + RULE_HITS_WITHIN;
    return events.filter((event) => isAhead(event)
      && applyRules([{ ...rule, enabled: true }], event, calendarOf(event.calendarId, household, event.calendarSummary)));
  };

  const rules = async () => {
    const from = await readyForPage();
    return from.settings.rules.map((rule) => ({ ...rule, hits: eventsHitBy(rule, from).length }));
  };

  // The first moment at which a rule changes the card: now, or the evening before and the morning of an entry it is about.
  const showChange = (before, after, rule) => {
    const { timeZone } = after.settings;
    const days = eventsHitBy(rule, after).slice(0, LOOKS_AT_ENTRIES).map((event) => getEventDayKey(event, timeZone));
    const looks = [now(), ...days.flatMap((day) => [wallTime(addDaysToKey(day, -1), '19:00', timeZone), wallTime(day, '07:00', timeZone)]).filter((at) => at > now())]
      .map((at) => ({ at: new Date(at).toISOString(), before: look(before, at).card, after: look(after, at).card }));
    return looks.find((each) => !isDeepStrictEqual(each.before, each.after)) ?? looks[0];
  };

  const saveRule = async (raw) => {
    const before = await ready();
    const id = typeof raw?.id === 'string' && raw.id ? raw.id : randomUUID();
    const known = before.settings.rules.find((rule) => rule.id === id);
    if (known?.origin === 'profile') throw new PublicError('This keyword belongs to a profile. Change it there.', 400, 'word_of_person');
    if (isTooLongToRemind(raw?.remind)) throw new PublicError(`The sentence for the mirror is too long. ${MAX_REMIND} characters are possible.`, 400, 'sentence_too_long');
    const rule = normalizeEntryRule({ createdAt: new Date(now()).toISOString(), ...raw, id });
    if (!rule) throw new PublicError('Say which entries the rule is about: one entry, a series or words in the title.', 400, 'no_match');
    await changeConfig((config) => {
      // A word that still stands in the old lists becomes a rule of its own.
      const isStored = config.services.context.eventHintRules.some((own) => own.id === id);
      const { services, ...rest } = isStored ? config : removeRule(config, id);
      return { ...rest, services: { ...services, context: { ...services.context, eventHintRules: upsertRule(services.context.eventHintRules, rule) } } };
    });
    await build('rule');
    return { rules: await rules(), newest: await readNewest(), ...showChange(before, state, rule) };
  };

  const deleteRule = async (id) => {
    const { settings } = await ready();
    const rule = settings.rules.find((each) => each.id === id);
    if (!rule) throw new PublicError('There is no such rule.', 404, 'no_such_rule');
    if (rule.origin === 'profile') await changeHousehold((household) => removeKeyword(household, id));
    else await changeConfig((config) => removeRule(config, id));
    await build('rule');
    return { rules: await rules(), newest: await readNewest() };
  };

  const parse = async (text, eventId) => {
    const { settings: { household }, events } = await ready();
    const event = events.find(({ id }) => id === eventId);
    const { owners } = calendarOf(event?.calendarId, household);
    return parseAnswer(text, { members: household.members, savedPlaces: household.savedPlaces, owners });
  };

  // A town for the weather is searched in every privacy mode: the weather service gets it anyway. An address stays in the house.
  const findPlaces = async (text, { isForWeather = false } = {}) => {
    const { settings } = await ready();
    if (settings.privacyMode === 'local-only' && !isForWeather) return [];
    return searchPlaces(text, { http, locale: settings.locale, onlyTowns: isForWeather });
  };

  const sources = async () => {
    const from = await ready();
    return [...poller.sources(), reader.source(forReader(from))].filter(Boolean);
  };
  const testSource = async (id) => {
    const from = await ready();
    return id === MODEL ? reader.test(forReader(from)) : poller.test(id);
  };

  // ---- while the server runs ----

  let timer = null;
  const everyMinute = () => {
    if (!state || now() - builtAt >= BUILD_EVERY) build('time');
    else poll().catch(complain('could not poll'));
  };
  const start = () => {
    build('start');
    timer = setInterval(everyMinute, MIN);
  };
  const stop = () => clearInterval(timer);

  return { start, stop, build, card, explain, questions, rules, saveRule, deleteRule, parse, findPlaces, sources, testSource };
};

module.exports = { createBriefService };
