import { MirrorError, api } from '../../app/api.js';
import { textsNow } from '../../texts/index.js';

// The routes of the brief (backend/src/brief/routesHttp.js).

// useRun() and useLoaded() know the words that every page has. What only the brief refuses gets its words here.
const inWords = async (answer) => {
  try {
    return await answer;
  } catch (error) {
    const details = textsNow().brief.codes[error.code];
    throw details ? new MirrorError(400, { details }) : error;
  }
};
// The page asks by itself, the card every minute. So a login that somebody has closed stays closed.
const get = (path, params) => inWords(api.get(path, { params, isByItself: true }));

export const fetchQuestions = async () => (await get('/brief/questions')).questions;
export const fetchRules = async () => (await get('/brief/rules')).rules;
// The entries of the calendars, for the title, the time and the series of what the brief talks about.
export const fetchEvents = async () => (await get('/display/calendar/events')).events;
//   at  a Date, or null for now
export const fetchCard = (at) => get('/brief/explain', { at: at?.toISOString() });
export const readWords = (text, eventId) => inWords(api.post('/brief/rules/parse', { text, eventId }));
export const saveRule = (rule) => inWords(api.post('/brief/rules', { rule }));
// A rule that is gone already is no problem: somebody was faster, or the first try had arrived.
export const deleteRule = async (id) => {
  try {
    await inWords(api.delete(`/brief/rules/${encodeURIComponent(id)}`));
  } catch (error) {
    if (error.code !== 'no_such_rule') throw error;
  }
};
