// Whose calendar is whose, read from the settings and written into them. Until the family has said it, the mirror guesses in
// the same way (backend/src/brief/who.js). Whether the name of a calendar sounds like work, the mirror says itself.

import { isSame } from '../../settings/merge.js';
import { bringBack, getAt, pathTo, setAt } from '../../settings/paths.js';

const GOOGLE_INFO = [['#holiday@group.v.calendar.google.com', 'holidays'], ['#contacts@group.v.calendar.google.com', 'birthdays']];
const ROLES = '/household/calendarRoles';
const LEFT_OUT = { role: 'ignore', info: null, work: false, mayLeave: false };

// Before there were roles, calendars were left out of the brief with a list. The first answer here ends it, so what it says
// becomes answers too.
const isLeftOutBefore = (id, { briefCalendarMode, briefIncludedCalendarIds, briefExcludedCalendarIds }) => (
  (briefCalendarMode === 'include_selected' && !briefIncludedCalendarIds.includes(id))
  || (briefCalendarMode === 'exclude_selected' && briefExcludedCalendarIds.includes(id)));
const rolesOfList = ({ services }, ids) => Object.fromEntries(ids.filter((id) => isLeftOutBefore(id, services.context)).map((id) => [id, LEFT_OUT]));
const hasRoles = ({ household }) => Object.keys(household.calendarRoles).length > 0;

const kindOf = (id) => GOOGLE_INFO.find(([ending]) => id.endsWith(ending))?.[1];

const ownerPath = (member, id) => pathTo('household', 'members', member, 'calendarIds', id);

//   calendar  { id, looksLikeWork }
// -> { role, owners: [member id], info, work, mayLeave, isOpen: nobody has said whose it is }
export const readRole = (tree, { id, looksLikeWork = false }) => {
  const { household } = tree;
  const stored = household.calendarRoles[id] ?? (hasRoles(tree) ? undefined : rolesOfList(tree, [id])[id]);
  const kind = kindOf(id);
  const owners = household.members.filter(({ calendarIds }) => calendarIds.includes(id)).map((member) => member.id);
  const role = stored?.role ?? ((kind && 'info') || (owners.length ? 'person' : 'shared'));
  return {
    role,
    owners: role === 'person' ? owners : [],
    info: role === 'info' ? stored?.info ?? kind ?? 'other' : null,
    work: stored?.work ?? looksLikeWork,
    mayLeave: Boolean(stored?.work && stored.mayLeave),
    isOpen: role === 'person' ? !owners.length : role === 'shared' && !stored,
  };
};

const withOwners = (tree, saved, id, owners) => tree.household.members.reduce((next, member) => {
  const path = ownerPath(member.id, id);
  const has = member.calendarIds.includes(id);
  if (owners.includes(member.id) === has) return next;
  if (has) return setAt(next, path, undefined);
  return getAt(saved, path) === undefined ? setAt(next, path, id) : bringBack(next, saved, path);
}, tree);

//   answer  { role, owners, info, work, mayLeave }. The calendar of a person without a person is an open question again. Somebody who
//           takes one person away and chooses another passes through it, and whether it is about work stays then
//   ids     of all calendars that the mirror knows
// -> a new tree. Setting it back gives exactly what is saved
export const writeRole = (tree, saved, calendar, { role, owners = [], info = null, work = false, mayLeave = false }, ids = []) => {
  const { id } = calendar;
  const stored = saved.household.calendarRoles;
  const before = hasRoles(saved) ? stored : rolesOfList(saved, ids);
  const now = hasRoles(saved) || hasRoles(tree) ? tree.household.calendarRoles : before;
  const answer = { role, info: role === 'info' ? info ?? before[id]?.info ?? kindOf(id) ?? 'other' : null, work, mayLeave: work && mayLeave };
  // What the mirror has guessed right needs no answer.
  const { isOpen, ...guess } = readRole(saved, calendar);
  const isGuessed = !before[id] && !isOpen && isSame(guess, { ...answer, owners });
  const { [id]: _, ...others } = now;
  const isNothing = role === 'person' && !owners.length && !before[id] && answer.work === Boolean(calendar.looksLikeWork);
  const next = isGuessed || isNothing ? others : { ...others, [id]: answer };
  return withOwners(setAt(tree, ROLES, isSame(next, before) ? stored : next), saved, id, owners);
};

// Everything about a calendar as it is saved.
export const takeBackRole = (tree, saved, id) => {
  const owners = saved.household.members.filter(({ calendarIds }) => calendarIds.includes(id)).map((member) => member.id);
  const path = `${ROLES}${pathTo(id)}`;
  return withOwners(setAt(tree, path, getAt(saved, path)), saved, id, owners);
};
