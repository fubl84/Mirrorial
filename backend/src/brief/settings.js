// What the brief takes from config.json and household.json. The settings of earlier versions keep their meaning where they
// still have one.

const { resolveTimeZone } = require('../time/zone');
const { MAX_LINES } = require('./card');
const { collectRules } = require('./entryRules');
const { WORDS } = require('./words');

const DEFAULT_LOOKAHEAD_DAYS = 10;

// 'de-AT' -> 'de'. A language the card does not speak becomes the one of the mirror.
const localeOf = (...asked) => asked.map((locale) => `${locale ?? ''}`.slice(0, 2).toLowerCase()).find((locale) => WORDS[locale]) || 'en';

const includes = (list, id) => Array.isArray(list) && list.includes(id);

// Calendars that were not part of the old brief stay out until somebody has said whose calendar is whose.
const withOldCalendarList = (household, { briefCalendarMode, briefIncludedCalendarIds, briefExcludedCalendarIds }, calendarIds) => {
  if (Object.keys(household.calendarRoles).length) return household;
  const isLeftOut = (id) => (briefCalendarMode === 'include_selected' && !includes(briefIncludedCalendarIds, id))
    || (briefCalendarMode === 'exclude_selected' && includes(briefExcludedCalendarIds, id));
  return { ...household, calendarRoles: Object.fromEntries(calendarIds.filter(isLeftOut).map((id) => [id, { role: 'ignore', info: null, work: false }])) };
};

const readSettings = ({ config, household, calendarIds }) => {
  const { context, llm } = config.services;
  const { eventHintRules, rules, signals } = context;
  return {
    household: withOldCalendarList(household, context, calendarIds),
    rules: collectRules({ eventHintRules, rules, members: household.members }),
    // services.context.signals of the settings page
    isOff: (signal) => signals[signal] === false,
    routineIsSingle: context.suppressRoutineRecurringEvents === false,
    // Up to version 1 the number of lines was a setting of the part on the mirror.
    maxLines: Math.min(MAX_LINES, Math.max(1, Math.round(Number(context.maxLines ?? config.moduleSettings?.daily_brief?.maxItems)) || MAX_LINES)),
    lookaheadDays: Math.max(1, Number(context.birthdayLookaheadDays) || DEFAULT_LOOKAHEAD_DAYS),
    privacyMode: llm.privacyMode,
    timeZone: resolveTimeZone(config.system.timezone),
    locale: localeOf(config.system.displayLocale),
  };
};

module.exports = { localeOf, readSettings };
