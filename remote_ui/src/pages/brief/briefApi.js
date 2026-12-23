import axios from 'axios';
import { API_BASE } from '../../api';

// The routes of the brief (backend/src/brief/routesHttp.js).

const get = async (path, params) => (await axios.get(`${API_BASE}${path}`, { params })).data;
const post = async (path, body) => (await axios.post(`${API_BASE}${path}`, body)).data;

export const fetchQuestions = async () => (await get('/brief/questions')).questions;
export const fetchRules = async () => (await get('/brief/rules')).rules;
export const fetchSources = async () => (await get('/brief/sources')).sources;
// The entries of the calendars, for the title, the time and the series of what the brief talks about.
export const fetchEvents = async () => (await get('/display/calendar/events')).events;
// at: a Date, or null for now
export const fetchCard = ({ at, locale }) => get('/brief/explain', { at: at?.toISOString(), locale });
export const findPlaces = async (text) => (await get('/brief/places', { q: text })).places;
export const readWords = (text, eventId) => post('/brief/rules/parse', { text, eventId });
export const testSource = (id) => post(`/brief/sources/${encodeURIComponent(id)}/test`);
export const saveRule = (rule) => post('/brief/rules', { rule });
export const deleteRule = async (id) => (await axios.delete(`${API_BASE}/brief/rules/${encodeURIComponent(id)}`)).data;
// Only the words of one member. What is not mentioned stays as it is, but somebody who is not in the list is removed.
export const saveWords = async (memberId, tags) => {
  const { members } = await get('/household');
  return (await post('/household', { members: members.map(({ id }) => (id === memberId ? { id, tags } : { id })) })).household;
};

// What went wrong and what to do about it.
export const problemOf = (error) => {
  const { status, data } = error.response || {};
  if (!status) return 'The mirror does not answer. Check that it is switched on and in the same network, then try again.';
  if (status === 429) return 'That was too much in a short time. Wait a minute, then try again.';
  if (status < 500 || status === 503) return data?.details || data?.error || 'The mirror did not accept this.';
  return 'Something went wrong on the mirror. Try again. If it happens again, restart the mirror.';
};
