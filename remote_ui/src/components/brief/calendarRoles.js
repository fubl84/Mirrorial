import { hasWords } from './rules';

// Whose calendar is whose. Until the family has said it, the mirror guesses in the same way (backend/src/brief/who.js).

const WORK_NAMES = ['Arbeit', 'Work', 'Büro', 'Office', 'Job', 'Dienst', 'Business'];
const GOOGLE_INFO = [['#holiday@group.v.calendar.google.com', 'holidays'], ['#contacts@group.v.calendar.google.com', 'birthdays']];

export const INFO_KINDS = { birthdays: 'Birthdays', holidays: 'Public holidays', school_holidays: 'School holidays', bins: 'Bins', other: 'Something else' };

// Before there was this list, calendars were left out of the brief in the settings. That counts until the first answer here.
const isLeftOutBefore = (id, { briefCalendarMode, briefIncludedCalendarIds = [], briefExcludedCalendarIds = [] }) => (
  (briefCalendarMode === 'include_selected' && !briefIncludedCalendarIds.includes(id))
  || (briefCalendarMode === 'exclude_selected' && briefExcludedCalendarIds.includes(id)));
const LEFT_OUT = { role: 'ignore', info: null, work: false };

const savedRoles = ({ calendarRoles }, calendars, context) => (Object.keys(calendarRoles).length
  ? calendarRoles
  : Object.fromEntries(calendars.filter(({ id }) => isLeftOutBefore(id, context)).map(({ id }) => [id, LEFT_OUT])));

//   context  services.context of the settings
// -> [{ calendar, role, owners: [member id], info, work, isOpen: nobody has said whose it is }]
export const readRoles = (household, calendars, context) => {
  const saved = savedRoles(household, calendars, context);
  return calendars.map((calendar) => {
    const { id, summary } = calendar;
    const googleInfo = GOOGLE_INFO.find(([ending]) => id.endsWith(ending))?.[1];
    const owners = household.members.filter((member) => member.calendarIds.includes(id)).map((member) => member.id);
    const role = saved[id]?.role ?? ((googleInfo && 'info') || (owners.length ? 'person' : 'shared'));
    return {
      calendar,
      role,
      owners: role === 'person' ? owners : [],
      info: role === 'info' ? saved[id]?.info ?? googleInfo ?? 'other' : null,
      work: saved[id]?.work ?? WORK_NAMES.some((word) => hasWords(summary, word)),
      isOpen: !saved[id] && role === 'shared',
    };
  });
};

// Writes what was chosen for one calendar into a copy of the household. The owners stand at the members.
export const writeRole = (household, calendars, context, id, { role, owners, info, work }) => {
  const calendarRoles = { ...savedRoles(household, calendars, context), [id]: { role, info, work } };
  // The calendar of a person without a person is an open question again.
  if (role === 'person' && !owners.length) delete calendarRoles[id];
  return {
    ...household,
    calendarRoles,
    members: household.members.map((member) => ({
      ...member,
      calendarIds: [...member.calendarIds.filter((each) => each !== id), ...(owners.includes(member.id) ? [id] : [])],
    })),
  };
};
