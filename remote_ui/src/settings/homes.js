// Every setting has exactly one home: the place where a person finds it. The page asks this table which menu item gets the
// amber number, where a link to a field leads, and what a changed setting is called.
//
//   [path, address, label]
//   path     "*" is one name or id, "**" is everything below, "{weather}" is the id of a part of this type
//   address  what stands behind "#/", $1 is the first id of the path. null: no page has it, and it stays as it is stored
//   label    its name in the texts of the page, texts/<page>.en.js under `settings`
//
// test/homes.test.js holds the table to what the mirror stores.

import { partsOf } from './paths.js';

export const HOMES = [
  // ---- Mirror ----
  ['/theme/primaryColor', 'mirror', 'mainColor'],
  ['/theme/secondaryColor', 'mirror', 'softColor'],
  ['/theme/accentColor', 'mirror', 'accentColor'],
  ['/theme/fontSizeBase', 'mirror', 'textSize'],
  ['/theme/fontFamily', 'mirror', 'font'],
  ['/festive/christmas/enabled', 'mirror/celebrations', 'christmas'],
  ['/festive/christmas/from', 'mirror/celebrations', 'christmasFrom'],
  ['/festive/christmas/to', 'mirror/celebrations', 'christmasTo'],
  ['/festive/christmas/look', 'mirror/celebrations', 'christmasLook'],
  ['/festive/birthday/enabled', 'mirror/celebrations', 'birthdays'],
  ['/festive/animations', 'mirror/celebrations', 'animations'],
  ['/scenes/enabled', 'mirror/times', 'times'],
  ['/scenes/starts/morning', 'mirror/times', 'morningStarts'],
  ['/scenes/starts/day', 'mirror/times', 'dayStarts'],
  ['/scenes/starts/night', 'mirror/times', 'nightStarts'],
  ['/scenes/nightLight', 'mirror/times', 'nightLight'],
  ['/modules/*/seen/morning', 'mirror/times/$1', 'seenMorning'],
  ['/modules/*/seen/day', 'mirror/times/$1', 'seenDay'],
  ['/modules/*/seen/night', 'mirror/times/$1', 'seenNight'],
  ['/layouts/*/gap', 'mirror', 'gap'],
  ['/layouts/*/places', 'mirror', 'order'],
  ['/layouts/*/places/*', 'mirror/$2', 'part'],
  ['/layouts/*/places/*/id', 'mirror/$2', 'part'],
  ['/layouts/*/places/*/x', 'mirror/$2', 'moved'],
  ['/layouts/*/places/*/y', 'mirror/$2', 'moved'],
  ['/layouts/*/places/*/w', 'mirror/$2', 'size'],
  ['/layouts/*/places/*/h', 'mirror/$2', 'size'],
  ['/layouts/*/places/*/align', 'mirror/$2', 'align'],
  ['/modules/*', 'mirror/$1', 'part'],
  ['/modules/*/type', 'mirror/$1', 'part'],
  ['/modules/{clock}/config/showSeconds', 'mirror/$1', 'seconds'],
  ['/modules/{weather}/config/displayName', 'mirror/$1', 'name'],
  ['/modules/{weather}/config/location', 'mirror/$1', 'place'],
  ['/modules/{weather}/config/lat', 'mirror/$1', 'place'],
  ['/modules/{weather}/config/lon', 'mirror/$1', 'place'],
  ['/modules/{calendar}/config/viewMode', 'mirror/$1', 'view'],
  ['/modules/{calendar}/config/maxItems', 'mirror/$1', 'entries'],
  ['/modules/{calendar}/config/daysToShow', 'mirror/$1', 'days'],
  ['/modules/{travel_time}/config/items', 'mirror/$1', 'order'],
  ['/modules/{travel_time}/config/items/*', 'mirror/$1/$2', 'way'],
  ['/modules/{travel_time}/config/items/*/id', 'mirror/$1/$2', 'way'],
  ['/modules/{travel_time}/config/items/*/label', 'mirror/$1/$2', 'name'],
  ['/modules/{travel_time}/config/items/*/enabled', 'mirror/$1/$2', 'shown'],
  ['/modules/{travel_time}/config/items/*/mode', 'mirror/$1/$2', 'travelBy'],
  ['/modules/{travel_time}/config/items/*/origin*', 'mirror/$1/$2', 'from'],
  ['/modules/{travel_time}/config/items/*/destination*', 'mirror/$1/$2', 'to'],
  ['/modules/{air}/config/pollen**', 'mirror/$1', 'pollen'],
  ['/modules/{air}/config/uv', 'mirror/$1', 'uv'],
  ['/modules/{air}/config/air', 'mirror/$1', 'air'],
  ['/modules/{departures}/config/stop**', 'mirror/$1', 'stop'],
  ['/modules/{departures}/config/walkMinutes', 'mirror/$1', 'walk'],
  ['/modules/{departures}/config/lines**', 'mirror/$1', 'lines'],
  ['/modules/{home_assistant}/config/entityCards', 'mirror/$1', 'order'],
  ['/modules/{home_assistant}/config/entityCards/*', 'mirror/$1/$2', 'tile'],
  ['/modules/{home_assistant}/config/entityCards/*/entityId', 'mirror/$1/$2', 'tile'],
  ['/modules/{home_assistant}/config/entityCards/*/name', 'mirror/$1/$2', 'name'],
  ['/modules/{home_assistant}/config/entityCards/*/color', 'mirror/$1/$2', 'color'],
  ['/modules/{home_assistant}/config/entityCards/*/displayType', 'mirror/$1/$2', 'tileSize'],
  ['/modules/{home_assistant}/config/entityCards/*/icon', 'mirror/$1/$2', 'icon'],
  // Twenty windows that are ticked at once are one change.
  ['/modules/{house_check}/config/things', 'mirror/$1', 'watched'],
  ['/modules/{house_check}/config/things/*', 'mirror/$1', 'watched'],
  ['/modules/{house_check}/config/things/*/entityId', 'mirror/$1', 'watched'],
  ['/modules/{house_check}/config/things/*/name', 'mirror/$1/$2', 'name'],
  ['/modules/{module_rotator}/config/rotationSeconds', 'mirror/$1', 'turnSeconds'],
  ['/modules/{module_rotator}/config/animation', 'mirror/$1', 'turnLook'],
  ['/modules/{module_rotator}/config/pages', 'mirror/$1', 'order'],
  ['/modules/{module_rotator}/config/pages/*', 'mirror/$2', 'part'],
  ['/modules/{module_rotator}/config/pages/*/id', 'mirror/$2', 'part'],
  ['/modules/{module_rotator}/config/pages/*/align', 'mirror/$2', 'align'],

  // ---- Daily brief ----
  ['/services/context/maxLines', 'brief', 'lines'],
  ['/services/context/signals/travel', 'brief', 'journeys'],
  ['/services/context/signals/household', 'brief', 'bins'],
  ['/services/context/signals/highlights', 'brief', 'calmEntries'],
  ['/services/context/signals/nextEvent', 'brief', 'nextEntry'],
  ['/services/context/signals/birthdays', 'brief', 'birthdays'],
  ['/services/context/suppressRoutineRecurringEvents', 'brief', 'withoutWeekly'],
  ['/services/context/eventHintRules**', 'brief', 'rules'],
  ['/services/context/rules**', 'brief', 'rules'],
  ['/services/llm/enabled', 'brief', 'useAi'],
  ['/services/llm/privacyMode', 'brief', 'mayLeave'],
  ['/services/context/tripLookaheadDays', null],
  ['/services/context/calendarSyncMinutes', null],
  // These three count until the first calendar has an owner.
  ['/services/context/briefCalendarMode', null],
  ['/services/context/briefIncludedCalendarIds**', null],
  ['/services/context/briefExcludedCalendarIds**', null],

  // ---- People and calendars ----
  ['/household/members', 'people', 'order'],
  ['/household/members/*', 'people/$1', 'person'],
  ['/household/members/*/id', 'people/$1', 'person'],
  ['/household/members/*/name', 'people/$1', 'name'],
  ['/household/members/*/birthdate', 'people/$1', 'birthday'],
  ['/household/members/*/nickname', 'people/$1', 'otherNames'],
  ['/household/members/*/commute/mode', 'people/$1', 'usualWay'],
  ['/household/members/*/places/work/address', 'people/$1', 'work'],
  ['/household/members/*/places/work/location**', 'people/$1', 'work'],
  ['/household/members/*/places/school/address', 'people/$1', 'school'],
  ['/household/members/*/places/school/location**', 'people/$1', 'school'],
  ['/household/members/*/places/work/label', 'people/$1', 'workName'],
  ['/household/members/*/places/school/label', 'people/$1', 'schoolName'],
  ['/household/members/*/tags**', 'people/$1', 'words'],
  ['/household/members/*/emails**', 'people/$1', 'emails'],
  ['/household/members/*/shareInBrief', 'people/$1', 'named'],
  ['/household/members/*/allowAgeReveal', 'people/$1', 'ageShown'],
  ['/household/members/*/calendarIds', 'people', 'calendars'],
  ['/household/members/*/calendarIds/*', 'people/$2', 'owner'],
  ['/household/calendarRoles', 'people', 'owner'],
  ['/household/calendarRoles/*', 'people/$1', 'owner'],
  ['/household/calendarRoles/*/role', 'people/$1', 'owner'],
  ['/household/calendarRoles/*/info', 'people/$1', 'owner'],
  ['/household/calendarRoles/*/work', 'people/$1', 'workCalendar'],
  ['/household/calendarRoles/*/mayLeave', 'people/$1', 'workForAi'],
  ['/sources', 'people', 'order'],
  ['/sources/*', 'people/$1', 'calendar'],
  ['/sources/*/id', 'people/$1', 'calendar'],
  ['/sources/*/type', 'people/$1', 'calendar'],
  ['/sources/*/name', 'people/$1', 'name'],
  ['/sources/*/enabled', 'people/$1', 'onMirror'],
  ['/sources/*/ownerEmails**', 'people/$1', 'emails'],
  ['/services/google/selectedCalendarIds', 'people', 'onMirror'],
  ['/services/google/selectedCalendarIds/*', 'people/$1', 'onMirror'],
  ['/services/calendars/colors', 'people', 'color'],
  ['/services/calendars/colors/*', 'people/$1', 'color'],
  ['/secrets/calendar.*', 'people/$1', 'link'],
  ['/household/home/address', 'people/home', 'address'],
  ['/household/home/location**', 'people/home', 'address'],
  ['/household/home/label', null],
  ['/household/travelMode', 'people/home', 'usualWay'],
  ['/household/savedPlaces', 'people', 'order'],
  ['/household/savedPlaces/*', 'people/$1', 'savedPlace'],
  ['/household/savedPlaces/*/id', 'people/$1', 'savedPlace'],
  ['/household/savedPlaces/*/name', 'people/$1', 'name'],
  ['/household/savedPlaces/*/address', 'people/$1', 'address'],
  ['/household/savedPlaces/*/location**', 'people/$1', 'address'],
  ['/household/savedPlaces/*/tags**', 'people/$1', 'otherNames'],
  ['/household/savedPlaces/*/category', null],
  ['/household/savedPlaces/*/indoor', null],
  ['/household/bins', 'people', 'order'],
  ['/household/bins/*', 'people/$1', 'bin'],
  ['/household/bins/*/id', 'people/$1', 'bin'],
  ['/household/bins/*/name', 'people/$1', 'name'],
  ['/household/bins/*/color', 'people/$1', 'color'],
  ['/household/bins/*/first', 'people/$1', 'firstCollection'],
  ['/household/bins/*/everyWeeks', 'people/$1', 'everyWeeks'],
  ['/household/bins/*/moved**', 'people/$1', 'collections'],
  ['/services/travel/homeAirport', 'people/near', 'airport'],
  ['/services/travel/closestTrainStation', 'people/near', 'trainStation'],
  ['/services/travel/closestBusStation', 'people/near', 'busStation'],
  ['/services/travel/closestTubeStation', 'people/near', 'tubeStation'],

  // ---- Connections ----
  ['/services/travel/googleRoutesEnabled', 'connections/googleRoutes', 'use'],
  ['/services/travel/googleRoutesForAllModes', 'connections/googleRoutes', 'allWays'],
  ['/services/travel/routingProvider', 'connections/openRouteService', 'use'],
  ['/services/travel/transportProvider', 'connections/aviationStack', 'use'],
  ['/services/travel/refreshMinutes', 'connections/googleRoutes', 'waysEvery'],
  ['/services/google/clientId', 'connections/googleCalendar', 'clientId'],
  ['/services/google/redirectUri', 'connections/googleCalendar', 'redirectUri'],
  ['/services/weather/provider', 'connections/weather', 'provider'],
  ['/services/llm/provider', 'connections/ai', 'provider'],
  ['/services/llm/model', 'connections/ai', 'model'],
  ['/services/llm/timeoutSeconds', 'connections/ai', 'longestWait'],
  ['/secrets/google.clientSecret', 'connections/googleCalendar', 'key'],
  ['/secrets/homeAssistant', 'connections/homeAssistant', 'key'],
  ['/secrets/weather.openweathermap', 'connections/weather', 'key'],
  ['/secrets/routes.google', 'connections/googleRoutes', 'key'],
  ['/secrets/routes.openrouteservice', 'connections/openRouteService', 'key'],
  ['/secrets/flights.aviationstack', 'connections/aviationStack', 'key'],
  ['/secrets/ai.*', 'connections/ai', 'key'],

  // ---- System ----
  ['/system/displayLocale', 'system', 'mirrorLanguage'],
  ['/system/timeFormat', 'system', 'timeFormat'],
  ['/system/timezone', 'system', 'timeZone'],
  ['/system/rotation', 'system', 'rotation'],
  ['/system/power/autoShutdownEnabled', 'system', 'offInTheEvening'],
  ['/system/power/autoShutdownTime', 'system', 'offAt'],
  ['/system/updates/daily', 'system', 'askDaily'],
  ['/system/backendUrl', null],
];

// Labels of whole things. They can be added and removed.
export const THINGS = ['person', 'savedPlace', 'bin', 'calendar', 'part', 'tile', 'way'];

const PIECES = { '**': '(?:/.*)?', '*': '([^/]*)', '.': '\\.' };
const patternOf = (path) => ({
  type: path.match(/\{(\w+)\}/)?.[1],
  pattern: new RegExp(`^${path.replace(/\*\*|[*.]|\{\w+\}/g, (piece) => PIECES[piece] ?? '([^/]+)')}$`),
});
const rows = HOMES.map(([path, address, label], rank) => ({ path, address, label, rank, ...patternOf(path) }));

export const rowsFor = (path, type = '') => rows.filter((row) => (!row.type || row.type === type) && row.pattern.test(path));

// A newer mirror can store something for a part that this page has no field for. It belongs to the part.
const OF_A_PART = { address: 'mirror/$1', pattern: /^\/modules\/([^/]*)\/.*$/ };

const known = new Map();
// Where a setting is found.
//   type  of the part, for a path that begins with /modules/
//   -> { key, address, page, thing, label, rank }. `key` is the same for paths that are one setting for a person, for example the
//      name and the coordinates of a place. `thing` is the last id of the address, '' when the page itself is the place.
//      `rank` is the place in the table, so changes stand in the order of the pages.
export const homeOf = (path, type) => {
  const name = `${type ?? ''}${path}`;
  if (!known.has(name)) {
    const [{ address, label, pattern, rank = HOMES.length } = OF_A_PART.pattern.test(path) ? OF_A_PART : {}] = rowsFor(path, type);
    const ids = pattern ? path.match(pattern).slice(1) : [];
    const [page, ...rest] = (address ?? '').replace(/\$(\d)/g, (all, number) => ids[number - 1]).split('/');
    const full = [page, ...rest].join('/');
    known.set(name, { key: `${full} ${label ?? path}`, address: full, page, thing: rest.length ? partsOf(`/${rest.at(-1)}`)[0] : '', label: label ?? 'other', rank });
  }
  return known.get(name);
};
