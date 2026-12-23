import { api } from '../../app/api.js';

export { problemOf } from '../../app/problem.js';

// The routes of the brief (backend/src/brief/routesHttp.js).

const get = (path, params) => api.get(path, { params });
const { post } = api;

export const fetchQuestions = async () => (await get('/brief/questions')).questions;
export const fetchRules = async () => (await get('/brief/rules')).rules;
export const fetchSources = async () => (await get('/brief/sources')).sources;
// The entries of the calendars, for the title, the time and the series of what the brief talks about.
export const fetchEvents = async () => (await get('/display/calendar/events')).events;
// at: a Date, or null for now
export const fetchCard = ({ at, locale }) => get('/brief/explain', { at: at?.toISOString(), locale });
export const readWords = (text, eventId) => post('/brief/rules/parse', { text, eventId });
export const testSource = (id) => post(`/brief/sources/${encodeURIComponent(id)}/test`);
export const saveRule = (rule) => post('/brief/rules', { rule });
export const deleteRule = (id) => api.delete(`/brief/rules/${encodeURIComponent(id)}`);
// Only the words of one member. What is not mentioned stays as it is, but somebody who is not in the list is removed.
export const saveWords = async (memberId, tags) => {
  const { members } = await get('/household');
  return (await post('/household', { members: members.map(({ id }) => (id === memberId ? { id, tags } : { id })) })).household;
};
