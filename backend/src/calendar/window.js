const { eventOverlapsWindow } = require('./icsParser');

// How far the calendars are read, and which part of it the calendar modules show.

const DAY = 24 * 3600000;
const READ_BACK = 30 * DAY; // the brief has to know the way there of a long trip
const SHOWN_BACK = DAY;
const DEFAULT_LOOKAHEAD_DAYS = 14;

const windowFor = ({ tripLookaheadDays }, now = Date.now()) => ({
  timeMin: new Date(now - READ_BACK).toISOString(),
  timeMax: new Date(now + (Number(tripLookaheadDays) || DEFAULT_LOOKAHEAD_DAYS) * DAY).toISOString(),
});

const isShown = (event, syncedAt) => eventOverlapsWindow(event, new Date(Date.parse(syncedAt) - SHOWN_BACK));

module.exports = { isShown, windowFor };
