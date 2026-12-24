// Whether a connection that does not work needs a person. Home names it with a button then, and the menu counts it.

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const RESTARTS_IN = 15 * MINUTE; // a server at home that is only restarted needs nobody yet

const secretOf = (id, { services: { weather, llm } }) => ({
  homeAssistant: 'homeAssistant',
  openRouteService: 'routes.openrouteservice',
  googleRoutes: 'routes.google',
  aviationStack: 'flights.aviationstack',
  weather: `weather.${weather.provider}`,
  ai: `ai.${llm.provider}`,
}[id]);

//   connection  of GET /api/state
//   facts       { tree, secrets, now }
// -> 'signedOut', 'refused', 'wrongAddress', 'atHome', 'noModel' or 'usedUp', or '' for what gets well by itself
export const needOf = ({ id, state, code, lastAnswerAt }, { tree, secrets, now }) => {
  if (state !== 'problem') return '';
  const isSilentFor = (time) => !lastAnswerAt || now - Date.parse(lastAnswerAt) > time;
  const secret = secrets[secretOf(id, tree)];
  // Nobody has a key for it, and what else can go wrong is said with its calendars.
  if (id === 'googleCalendar') return code === 'signed_out' ? 'signedOut' : '';
  if (code === 'auth') return 'refused';
  if (secret?.host) {
    if (code === 'format' || code === 'not_found') return 'wrongAddress';
    if (code === 'network' && isSilentFor(RESTARTS_IN)) return 'atHome';
  }
  if (id === 'ai' && code === 'not_found') return 'noModel';
  // Asked too often, or nothing left of what was paid for. The first is over after a while.
  return code === 'limit' && secret && isSilentFor(DAY) ? 'usedUp' : '';
};
