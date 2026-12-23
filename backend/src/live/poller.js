const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { recordsIn } = require('../runtime/jsonStore');
const { getLocalDateKey } = require('../time/zone');
const { isStanding, nextPoll, planPolls, validUntil, withinBudget } = require('./pace');

// Asks the sources for what the brief wants to know, at the pace of pace.js, and keeps the answers. One request at a
// time, so a small board is never busy with this. Everything it knows is in one plain object that goes to disk after
// each round, so a restart loses neither an answer nor a daily count:
//
//   asks[lookup.key]     { lookup, triedAt, answeredAt, value: LiveValue, gone: ids of sources that do not know it,
//                          complaint: what went wrong with this lookup itself }
//   sources[provider.id] { day, calls, answeredAt, failures, waitUntil, refusedKey, error: { kind, at } }
//
//   createPoller({ providers, store, now, timeZone, log })
//     store     { read() -> object | null (once, at the start), write(object) -> Promise }
//     timeZone  () -> the zone of the mirror. The day of a daily limit ends at its midnight
//
//   LiveValue = { key, status, approximate, source, observedAt, validUntil, value }
//     approximate   the source misses delays (trains) or traffic (cars)
//     value         train, flight   delayMinutes, arriveDelayMinutes, platform, cancelled
//                   route           minutes (from leaving until params.arriveBy), mode, line and lineAt (the first ride)
//                   hours           hours: [{ t, mm, prob, snow, temp }], one per hour from t on
//                   alerts          warnings: [{ code, severity, onset, expires }]
//                   holidays        holidays: [{ name, from, to, school }], from and to are days
//                   What the source does not know is left out.

const MIN = 60 * 1000;
const TIMEOUT_MS = 10 * 1000;
const WAITS = [5 * MIN, 15 * MIN, 60 * MIN];
const LIMIT_WAIT = 60 * MIN;

// A detail that is undefined is gone after a restart, so it must not count.
const known = (params) => Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined));
const isSameQuestion = (a, b) => a.kind === b.kind && isDeepStrictEqual(known(a.params), known(b.params))
  && (isStanding(a) || a.eventAt === b.eventAt);

// Recognises a refused key without writing it down.
const markOf = (key) => createHash('sha256').update(JSON.stringify(key)).digest('hex').slice(0, 12);

const createPoller = ({ providers, store, now, timeZone, log }) => {
  const stored = store.read();
  const state = { asks: recordsIn(stored?.asks), sources: recordsIn(stored?.sources) };

  const sourceOf = (id) => {
    state.sources[id] ??= {};
    return state.sources[id];
  };
  const callsToday = (id, at) => (sourceOf(id).day === getLocalDateKey(at, timeZone()) ? sourceOf(id).calls : 0);
  const countCall = (id, at) => Object.assign(sourceOf(id), { calls: callsToday(id, at) + 1, day: getLocalDateKey(at, timeZone()) });
  const hasKey = (provider) => !provider.secret || provider.key() !== null;
  const keyState = (provider) => {
    if (!provider.secret) return 'none';
    if (hasKey(provider)) return 'set';
    return provider.isStored() ? 'switched_off' : 'missing';
  };
  const isRefused = (provider) => Boolean(sourceOf(provider.id).refusedKey) && sourceOf(provider.id).refusedKey === markOf(provider.key());

  // What an answer is still worth. A way that is out of date stays as the plan until the event: without it there would
  // be no time to leave at all. A train or a flight has its plan in the calendar.
  const valueAt = ({ lookup, value }, at) => {
    if (!value || at < value.validUntil) {
      return value ?? null;
    }
    const staysAsPlan = lookup.kind === 'route' && value.status !== 'unknown' && at < lookup.eventAt
      && providers.find(({ id }) => id === value.source)?.keepsPlan !== false;
    return staysAsPlan ? { ...value, status: 'scheduled', validUntil: lookup.eventAt } : null;
  };

  const forgetOutdated = (at) => {
    const outdated = Object.values(state.asks).filter((ask) => ask.value && !valueAt(ask, at));
    outdated.forEach((ask) => { delete ask.value; });
    return outdated.length > 0;
  };

  const canAsk = (provider, lookup, at) => at >= (sourceOf(provider.id).waitUntil ?? 0)
    && !isRefused(provider)
    && !state.asks[lookup.key]?.gone?.includes(provider.id)
    && withinBudget({ calls: callsToday(provider.id, at), cap: provider.dailyCap, eventAt: lookup.eventAt, now: at });

  // The first source that can answer now. A source that has to wait is not replaced by a weaker one while its last
  // answer still counts.
  const chooseProvider = (lookup, at) => {
    const value = state.asks[lookup.key]?.value;
    for (const provider of providers.filter((candidate) => candidate.covers(lookup) && hasKey(candidate))) {
      if (canAsk(provider, lookup, at)) {
        return provider;
      }
      if (value?.source === provider.id && at < value.validUntil) {
        return null;
      }
    }
    return null;
  };

  // The lookups may be replaced while a request is under way. Then its answer belongs to no question any more.
  const askOf = (lookup) => {
    const ask = state.asks[lookup.key];
    return ask && isSameQuestion(ask.lookup, lookup) ? ask : null;
  };

  const noteFailure = (provider, error, at, keyMark) => {
    const source = sourceOf(provider.id);
    source.error = { kind: error.kind, at };
    if (error.kind === 'auth' && provider.secret) {
      source.refusedKey = keyMark;
    } else if (error.kind === 'auth' || error.kind === 'limit') {
      source.waitUntil = at + Math.max(LIMIT_WAIT, error.retryAfterMs);
    } else {
      source.failures = (source.failures ?? 0) + 1;
      source.waitUntil = at + WAITS[Math.min(source.failures, WAITS.length) - 1];
    }
    log(`[live] ${provider.id}: ${error.kind}, ${error.message}${error.sample ? `: ${error.sample}` : ''}`);
  };

  const noteAnswer = (provider, at) => {
    const { day, calls } = sourceOf(provider.id);
    state.sources[provider.id] = { day, calls, answeredAt: at };
  };

  const request = async (provider, lookup, at) => {
    // Taken before the answer: meanwhile the user may save another key, and that one was not refused.
    const keyMark = provider.secret && markOf(provider.key());
    try {
      const answer = await provider.fetch(lookup, {
        now: at, signal: AbortSignal.timeout(TIMEOUT_MS), onRequest: () => countCall(provider.id, at),
      });
      noteAnswer(provider, at);
      return { answer };
    } catch (error) {
      if (error.kind === 'not_found') {
        noteAnswer(provider, at);
      } else {
        noteFailure(provider, error, at, keyMark);
      }
      return { error: error.kind };
    }
  };

  // Goes down the list of sources until one answers. Every failure takes its source off the list, so this ends.
  const poll = async (lookup, at) => {
    let asked = false;
    while (askOf(lookup)) {
      const provider = chooseProvider(lookup, at);
      if (!provider) {
        break;
      }
      asked = true;
      askOf(lookup).triedAt = at;
      const { answer, error } = await request(provider, lookup, at);
      const ask = askOf(lookup) ?? {};
      if (answer) {
        const { status, approximate = false, value } = answer;
        ask.answeredAt = at;
        ask.value = {
          key: lookup.key, status, approximate, source: provider.id, observedAt: at, validUntil: validUntil(lookup, at), value,
        };
        break;
      }
      if (error === 'not_found') {
        ask.gone = [...ask.gone ?? [], provider.id];
      }
    }
    return asked;
  };

  // One lookup that cannot be handled must not stop the others. It is tried again every minute, but logged once.
  const complain = (lookup, error) => {
    const ask = state.asks[lookup.key] ?? {};
    if (ask.complaint !== error.message) {
      log(`[live] ${lookup.key}: ${error.message}`);
      ask.complaint = error.message;
    }
  };
  const attempt = (lookup, step) => {
    try {
      return step();
    } catch (error) {
      complain(lookup, error);
      return null;
    }
  };

  const round = async () => {
    const at = now();
    let changed = forgetOutdated(at);
    const lookups = Object.values(state.asks)
      .filter((ask) => attempt(ask.lookup, () => { nextPoll(ask.lookup, ask, at, timeZone()); return true; }))
      .map(({ lookup }) => lookup);
    for (const lookup of planPolls({ lookups, state: state.asks, now: at, timeZone: timeZone() })) {
      const asked = await poll(lookup, at).catch((error) => complain(lookup, error));
      changed = asked || changed;
    }
    if (changed) {
      await store.write(state);
    }
  };

  // Called once a minute. A round that takes longer is not started twice.
  let running = null;
  const tick = () => {
    running ??= round().finally(() => { running = null; });
    return running;
  };

  // The questions of the brief. An answer stays only while its question stays the same: when the appointment moves or
  // gets another place, the old way is worth nothing.
  const setLookups = (lookups) => {
    state.asks = Object.fromEntries(lookups.map((lookup) => {
      const ask = state.asks[lookup.key];
      return [lookup.key, ask && isSameQuestion(ask.lookup, lookup) ? { ...ask, lookup } : { lookup }];
    }));
  };

  const values = () => {
    const at = now();
    return Object.fromEntries(Object.entries(state.asks)
      .map(([key, ask]) => [key, valueAt(ask, at)])
      .filter(([, value]) => value));
  };

  const stateOf = (provider, at) => {
    const { waitUntil = 0, answeredAt } = sourceOf(provider.id);
    if (isRefused(provider)) return 'key_refused';
    if (callsToday(provider.id, at) >= provider.dailyCap) return 'daily_limit';
    if (at < waitUntil) return 'waiting';
    return answeredAt ? 'works' : 'not_asked';
  };

  // For the admin: one row per source.
  const sources = () => {
    const at = now();
    return providers.map((provider) => {
      const { answeredAt = null, waitUntil = 0, error = null } = sourceOf(provider.id);
      const usable = hasKey(provider) && !isRefused(provider);
      const polls = Object.values(state.asks)
        .map((ask) => attempt(ask.lookup, () => (usable && provider.covers(ask.lookup) && !ask.gone?.includes(provider.id)
          ? nextPoll(ask.lookup, ask, at, timeZone())
          : null)))
        .filter((next) => next !== null);
      return {
        id: provider.id,
        kinds: provider.kinds,
        attribution: provider.attribution,
        key: keyState(provider),
        state: stateOf(provider, at),
        lastAnswerAt: answeredAt,
        nextPollAt: polls.length ? Math.max(at, waitUntil, Math.min(...polls)) : null,
        error,
        callsToday: callsToday(provider.id, at),
        dailyCap: provider.dailyCap,
      };
    });
  };

  // "Test now": asks for a public place. An answer also ends a wait or a refusal. null when there is no such source.
  const test = async (id) => {
    const provider = providers.find((candidate) => candidate.id === id);
    if (!provider) {
      return null;
    }
    if (!hasKey(provider)) {
      return { works: false, error: provider.isStored() ? 'switched_off' : 'auth', answer: null };
    }
    const at = now();
    const { answer = null, error = null } = await request(provider, provider.example(at), at);
    await store.write(state);
    return { works: error === null || error === 'not_found', error, answer };
  };

  return { setLookups, tick, values, sources, test };
};

module.exports = { createPoller };
