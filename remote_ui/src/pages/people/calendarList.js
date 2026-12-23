// One list of all calendars, wherever they come from. What is stored about them stands in the settings, their names and how
// they are doing in the answer of GET /api/calendars.

import { getAt, pathTo, rowsOf } from '../../settings/paths.js';
import { readRole } from './calendarRoles.js';

export const COLORS = '/services/calendars/colors';
export const SELECTED = '/services/google/selectedCalendarIds';

export const secretOf = (id) => `calendar.${id}`;
const colorOf = (tree, id) => getAt(tree, `${COLORS}${pathTo(id)}`);

const RANKS = { shared: 1, info: 100, ignore: 101 };
// What nobody has said an owner for comes first, then what is about everybody, then the people in their order.
const rankOf = (tree, calendar) => {
  const { role, owners, isOpen } = readRole(tree, calendar);
  if (isOpen) return 0;
  return RANKS[role] ?? 2 + Math.min(...owners.map((owner) => tree.household.members.findIndex(({ id }) => id === owner)));
};
const lowest = (ranks) => (ranks.length ? Math.min(...ranks) : 1);
const problemOf = (status) => (status?.status === 'error' ? status.code || (status.reconnectRequired && 'signed_out') || 'other' : '');

//   answer  of GET /api/calendars, or null as long as it is not there
//   names   { id: name } that the page has learned
//   -> [{ id, kind, name, host, color, looksLikeWork, problem, isRemoved, wasOn, isOn, parts, rank }], in their order
//      kind     'link', 'google', or 'account' with its calendars in `parts`
//      problem  a code, '' = none
//      wasOn    whether the saved settings have it on the mirror. The place in the list goes by what is saved, so that no row
//               jumps away while somebody works in it
export const listCalendars = ({ saved, draft, secrets, names, answer }) => {
  const known = answer?.calendars ?? [];
  const statusOf = (id) => answer?.sources.find((source) => source.id === id);
  const about = (calendar) => ({ id: calendar.id, looksLikeWork: calendar.looksLikeWork, rank: rankOf(saved, calendar) });

  const bySource = rowsOf(saved.sources, draft.sources).map(({ id, value, isRemoved }) => {
    const own = known.filter(({ sourceId }) => sourceId === id);
    const isAccount = value.type === 'caldav';
    const color = colorOf(draft, id);
    const parts = isAccount
      ? own.map((calendar) => ({ ...about(calendar), kind: 'part', name: calendar.summary, account: value.name, color: colorOf(draft, calendar.id) ?? color }))
      : [];
    // `false` says that there is none. What is not named at all is not known yet.
    const secret = secrets[secretOf(id)];
    const hasLink = secret !== false;
    const { host = '', user = '' } = secret || {};
    const isOn = value.enabled;
    return {
      ...about({ id, looksLikeWork: own[0]?.looksLikeWork }),
      ...(isAccount ? { rank: lowest(parts.map(({ rank }) => rank)) } : {}),
      kind: isAccount ? 'account' : 'link',
      name: value.name || (!isAccount && own[0]?.summary) || host,
      parts: parts.sort((a, b) => a.rank - b.rank),
      hasLink,
      problem: isOn && (hasLink ? problemOf(statusOf(id)) : 'no_link'),
      wasOn: getAt(saved, pathTo('sources', id))?.enabled ?? true,
      host, user, color, isOn, isRemoved,
    };
  });

  const ofGoogle = known.filter(({ sourceId }) => !sourceId);
  const [chosen, chosenNow] = [getAt(saved, SELECTED), getAt(draft, SELECTED)];
  // The mirror may not know them at the moment, for example when Google is not connected.
  const others = [...new Set([...chosen, ...chosenNow])].filter((id) => !ofGoogle.some((calendar) => calendar.id === id));
  const account = statusOf('google');
  const problem = answer?.lastSyncedAt && !account ? 'not_connected' : problemOf(account);
  const google = [...ofGoogle, ...others.map((id) => ({ id, summary: names[id] ?? id, isGone: account?.status === 'ready' }))].map((calendar) => {
    const isOn = chosenNow.includes(calendar.id);
    return {
      ...about(calendar),
      kind: 'google',
      name: calendar.summary,
      parts: [],
      problem: isOn && (calendar.isGone ? 'gone' : problem),
      color: colorOf(draft, calendar.id) ?? calendar.backgroundColor,
      wasOn: chosen.includes(calendar.id),
      isOn,
    };
  });
  return [...google, ...bySource].sort((a, b) => a.rank - b.rank);
};
