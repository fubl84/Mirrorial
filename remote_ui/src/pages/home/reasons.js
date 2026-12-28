// What needs a look: only what a person can do something about, each with one button. What gets well by itself is no reason.
// It works with the saved settings, with what the mirror says about itself, and with words in both languages.

import { CalendarPlus, CalendarX2, CircleHelp, CloudSun, FileWarning, KeyRound, Languages, Link, LockKeyhole, MapPin, MessageCircleQuestion, MonitorX, PackageOpen, Unplug, Users } from 'lucide-react';
import { needOf } from '../../app/needs.js';
import { UPDATES, isRunning } from '../../app/updates.js';
import { listCalendars } from '../people/calendarList.js';
import { readRole } from '../people/calendarRoles.js';
import { pathTo } from '../../settings/paths.js';
import { pagesOf, placesAt } from '../mirror/parts.js';

const DAY = 24 * 60 * 60_000;
const isOlder = (time, age, now) => !time || now - Date.parse(time) > age;

// The parts that are seen on this side, also those that take turns: [[id, { type, config }]]
export const partsOn = (tree, side) => placesAt(tree, side)
  .flatMap(({ id }) => [id, ...pagesOf(tree, id).map((page) => page.id)])
  .filter((id) => tree.modules[id])
  .map((id) => [id, tree.modules[id]]);

// The service that is chosen has the name, not what it is for.
export const nameOfService = (id, { services }, { connections: { names, choices } }) => {
  const chosen = { weather: services.weather.provider, ai: services.llm.provider }[id];
  return (chosen !== 'custom' && choices.provider?.[chosen]) || names[id] || id;
};

// ---- connections ----

// -> { reasons, silent: [{ id, name }] of what does not answer at the moment }
const ofConnections = (facts, texts) => {
  const { look } = texts.home;
  const troubled = (facts.answer?.connections ?? []).filter(({ state }) => state === 'problem').map((connection) => ({ id: connection.id, need: needOf(connection, facts) }));
  // Google that has signed the mirror out is said with its calendars.
  const all = troubled.filter(({ need }) => need !== 'signedOut').map(({ id, need }) => {
    const name = nameOfService(id, facts.tree, texts);
    const words = look[need];
    return { id, name, reason: words && { id: `connection ${id}`, icon: words === look.refused ? KeyRound : Unplug, title: words.title(name), text: words.text, button: words.button, to: `connections/${id}` } };
  });
  return { reasons: all.map(({ reason }) => reason).filter(Boolean), silent: all.filter(({ reason }) => !reason).map(({ id, name }) => ({ id, name })) };
};

// A key belongs to a service that somebody has chosen. After a backup file without keys, or when the file with the keys was
// damaged, it is not there.
const missingKeys = ({ tree, secrets, side }) => {
  const { travel, weather, llm } = tree.services;
  const hasThings = partsOn(tree, side).some(([, { config }]) => (config.entityCards ?? config.things ?? []).length > 0);
  const wanted = [
    ['homeAssistant', hasThings && 'homeAssistant'],
    ['weather', weather.provider === 'openweathermap' && 'weather.openweathermap'],
    ['googleRoutes', travel.googleRoutesEnabled && 'routes.google'],
    ['openRouteService', travel.routingProvider === 'openrouteservice' && 'routes.openrouteservice'],
    ['aviationStack', travel.transportProvider === 'aviationstack' && 'flights.aviationstack'],
    ['ai', llm.enabled && llm.privacyMode !== 'off' && `ai.${llm.provider}`],
  ];
  return wanted.filter(([, name]) => name && !secrets[name]).map(([id]) => id);
};
// Something in use has lost its key or its link.
const isKeyMissing = (facts) => {
  const { tree: { sources, services }, secrets } = facts;
  const isGoogleUsed = services.google.selectedCalendarIds.length > 0;
  return missingKeys(facts).length > 0 || sources.some(({ id }) => !secrets[`calendar.${id}`]) || (isGoogleUsed && !secrets['google.clientSecret']);
};
const ofKeys = (facts, texts) => {
  const missing = missingKeys(facts);
  if (!missing.length) return [];
  const { title, text, button } = texts.home.look.noKey;
  const names = texts.format.list(missing.map((id) => nameOfService(id, facts.tree, texts)));
  return [{ id: 'keys', icon: KeyRound, title: title(names, missing.length), text: text(names, missing.length), button, to: missing.length === 1 ? `connections/${missing[0]}` : 'connections' }];
};

// ---- calendars ----

const ofCalendars = ({ tree, secrets, names, calendars, answer, now }, texts) => {
  const { home: { look }, people, format } = texts;
  const all = listCalendars({ saved: tree, draft: tree, secrets, names, answer: calendars });
  const shown = all.filter(({ isOn }) => isOn);
  const readAt = (id) => calendars?.sources.find((source) => source.id === id)?.lastSuccessAt;
  const when = (time) => (time ? format.when(time, new Date(now)) : '');
  const listed = (some) => format.list(some.map(({ name }) => name));
  const because = (code) => people.calendar.why[code] ?? people.calendar.why.other;

  const google = shown.filter(({ kind }) => kind === 'google');
  const isOut = google.some(({ problem }) => problem === 'signed_out') || answer?.connections?.some(({ code }) => code === 'signed_out');
  const isAway = google.some(({ problem }) => problem === 'not_connected');
  const unread = [
    ...google.filter(({ problem }) => problem === 'gone'),
    ...shown.filter(({ id, kind, problem }) => kind !== 'google' && problem && problem !== 'no_link' && isOlder(readAt(id), DAY, now)),
  ];
  // Without the internet several are silent, and that is one thing to look at.
  const silent = unread.filter(({ problem }) => problem === 'network');
  const single = silent.length > 1 ? unread.filter(({ problem }) => problem !== 'network') : unread;
  const isGoogleSilent = !isOut && !isAway && google.some(({ problem }) => problem && problem !== 'gone') && isOlder(readAt('google'), DAY, now);
  const withoutLink = shown.filter(({ problem }) => problem === 'no_link');
  const open = shown.flatMap((calendar) => (calendar.kind === 'account' ? calendar.parts : [calendar])).filter((calendar) => readRole(tree, calendar).isOpen);
  const placeOf = ({ id }) => `people/${id}`;
  return [
    isOut && { id: 'googleOut', icon: CalendarX2, title: look.googleOut.title, text: look.googleOut.text(google.length, when(readAt('google'))), button: look.googleOut.button, to: 'connections/googleCalendar' },
    isAway && { id: 'googleAway', icon: CalendarX2, title: look.googleAway.title, text: look.googleAway.text(google.length), button: look.googleAway.button, to: 'connections/googleCalendar' },
    isGoogleSilent && { id: 'googleSilent', icon: CalendarX2, title: look.unread.title(texts.connections.names.googleCalendar), text: look.unread.text(because(google.find(({ problem }) => problem).problem), when(readAt('google'))), button: look.unread.button, to: 'connections/googleCalendar' },
    silent.length > 1 && { id: 'unreadTogether', icon: CalendarX2, title: look.unread.together(silent.length), text: `${listed(silent)}. ${because('network')}.`, button: look.unread.button, to: 'people' },
    ...single.map((calendar) => ({ id: `unread ${calendar.id}`, icon: CalendarX2, title: look.unread.title(calendar.name), text: look.unread.text(because(calendar.problem), when(readAt(calendar.kind === 'google' ? 'google' : calendar.id))), button: look.unread.button, to: placeOf(calendar) })),
    withoutLink.length > 0 && { id: 'noLink', icon: Link, title: look.noLink.title(withoutLink.length), text: look.noLink.text(listed(withoutLink)), button: look.noLink.button, to: placeOf(withoutLink[0]) },
    open.length > 0 && { id: 'whose', icon: CircleHelp, title: look.whose.title(open.length), text: look.whose.text(listed(open)), button: look.whose.button, setting: `/household/calendarRoles${pathTo(open[0].id)}` },
  ].filter(Boolean);
};

// ---- the place for the weather, and a new household ----

const BERLIN = { lat: 52.52, lon: 13.41 }; // was filled in for everybody
const isBerlin = (text = '') => /berlin/i.test(text);

const ofHousehold = ({ tree, side }, texts) => {
  const { home: { look }, format } = texts;
  const { household, sources, services, system } = tree;
  const hasPeople = household.members.length > 0;
  const hasCalendar = sources.length > 0 || services.google.selectedCalendarIds.length > 0;
  const weather = partsOn(tree, side).filter(([, { type, config: { lat, lon } }]) => type === 'weather' && lat === BERLIN.lat && lon === BERLIN.lon);
  const settingOf = ([id]) => `/modules${pathTo(id)}/config/location`;
  const elsewhere = weather.find(([, { config: { location } }]) => location && !isBerlin(location));
  // Nobody has chosen it, and they live somewhere else, or have not said yet where.
  const untouched = weather.find(([, { config: { location } }]) => isBerlin(location));
  const isNew = !hasPeople || !hasCalendar;
  const isTheirs = household.home.address ? isBerlin(household.home.address) : !isNew;
  return [
    !hasPeople && { id: 'people', icon: Users, ...look.people, to: 'people' },
    !hasCalendar && { id: 'calendar', icon: CalendarPlus, ...look.calendar, to: 'people' },
    elsewhere && { id: 'berlin', icon: CloudSun, title: look.berlin.title, text: look.berlin.text(elsewhere[1].config.location), button: look.berlin.button, setting: settingOf(elsewhere) },
    untouched && !isTheirs && { id: 'place', icon: MapPin, ...look.place, setting: settingOf(untouched) },
    isNew && system.displayLocale !== format.language && { id: 'language', icon: Languages, title: look.language.title(format.languageName(system.displayLocale)), text: look.language.text, button: look.language.button, setting: '/system/displayLocale' },
  ].filter(Boolean);
};

// ---- damaged files ----

// A power cut can hit several files at once. That is one thing to know about the settings, and one about the keys. The second is
// over when they are entered again or loaded.
const ofDamaged = (facts, { home: { look: { damaged: words } }, format }) => {
  const { copies, hidden, now } = facts;
  const news = (copies?.oldCopies ?? []).filter(({ kind, name }) => kind === 'damaged' && !hidden.includes(name));
  const isKeys = ({ name }) => name.startsWith('secrets.');
  const about = (what, some, to) => some.length > 0 && {
    id: `damaged ${what}`,
    icon: FileWarning,
    title: words[what].title,
    text: words[what].text(format.when(some.map(({ at }) => at).sort().at(-1), new Date(now))),
    button: words[what].button,
    to,
    hides: some.map(({ name }) => name),
  };
  return [isKeyMissing(facts) && about('keys', news.filter(isKeys), 'system/backup'), about('settings', news.filter((copy) => !isKeys(copy)), 'system/copies')].filter(Boolean);
};

// ---- a new version ----

// Where the device has no package of it, nobody can do anything.
const ofUpdates = ({ updates, hidden }, { home: { look } }) => {
  const { offer, hindrance, job } = updates ?? {};
  const name = `version ${offer?.version}`;
  if (!offer || hindrance === 'no_package' || isRunning(job) || hidden.includes(name)) return [];
  return [{ id: 'update', icon: PackageOpen, isFriendly: true, title: look.update.title(offer.version), text: look.update.text, button: look.update.button, to: UPDATES, hides: [name] }];
};

//   facts  { tree, secrets, names, side, now, isPictureStill, questions, answer: GET /api/state, calendars: GET /api/calendars,
//            copies: GET /api/settings/old-copies, updates: GET /api/updates, hidden: what `hides` had },
//          null for what is not there
// -> { reasons: [{ id, icon, title, text, button, to | setting | what, hides? }], silent: names }
//      setting  a path in the settings, its field takes the focus
//      what     a command of pages/system/Power.jsx
//      hides    names of copies or versions, or 'pin', that somebody does not want to see again
export const reasonsOf = (facts, texts) => {
  const { home: { look }, shell } = texts;
  const { reasons, silent } = ofConnections(facts, texts);
  const ofAllCalendars = ofCalendars(facts, texts);
  // Google does not answer since a day: that is a reason, and one is enough.
  const isGoogleSaid = ofAllCalendars.some(({ to }) => to === 'connections/googleCalendar');
  const ofHome = ofHousehold(facts, texts);
  // A new household has more important things to do than the key of a service.
  const isNew = ofHome.some(({ id }) => id === 'people' || id === 'calendar');
  return {
    reasons: [
      ...(facts.isPictureStill ? [{ id: 'picture', icon: MonitorX, title: shell.still.title, text: shell.still.text, button: shell.still.restart, what: 'picture' }] : []),
      ...ofDamaged(facts, texts),
      ...(isNew ? ofHome : []),
      ...reasons,
      ...ofKeys(facts, texts),
      ...ofAllCalendars,
      ...(isNew ? [] : ofHome),
      ...(facts.questions ? [{ id: 'questions', icon: MessageCircleQuestion, isFriendly: true, title: look.questions.title(facts.questions), text: look.questions.text, button: look.questions.button, to: 'brief' }] : []),
      ...ofUpdates(facts, texts),
      // The one place of the page that reminds of it.
      ...(facts.answer?.hasPin === false && !facts.hidden.includes('pin') ? [{ id: 'pin', icon: LockKeyhole, isFriendly: true, ...look.pin, to: 'system/pin', hides: ['pin'] }] : []),
    ],
    silent: silent.filter(({ id }) => id !== 'googleCalendar' || !isGoogleSaid).map(({ name }) => name),
  };
};
