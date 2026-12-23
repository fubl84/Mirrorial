// The calendars of the Google account and their entries.

const { explainFetchError } = require('../calendar/subscription');
const { titleOf } = require('../calendar/title');
const { windowFor } = require('../calendar/window');
const { formatGoogleAuthError } = require('./account');

const withSelectedCalendars = (config, selectedCalendarIds) => ({
  ...config, services: { ...config.services, google: { ...config.services.google, selectedCalendarIds } },
});

const googleRequest = async (client, url, params = {}) => {
  const response = await client.request({ url, params });
  return response.data;
};

const summarizeCalendar = (calendar) => ({
  id: calendar.id,
  summary: calendar.summary,
  primary: Boolean(calendar.primary),
  backgroundColor: calendar.backgroundColor,
  foregroundColor: calendar.foregroundColor,
  accessRole: calendar.accessRole,
});

const normalizeEvent = (event, calendar) => {
  const startValue = event.start?.dateTime || event.start?.date;
  const endValue = event.end?.dateTime || event.end?.date || startValue;

  return {
    id: event.id,
    status: event.status,
    title: titleOf(event.summary || ''),
    description: event.description || '',
    location: event.location || '',
    start: startValue,
    end: endValue,
    isAllDay: !event.start?.dateTime,
    htmlLink: event.htmlLink || '',
    calendarId: calendar.id,
    calendarSummary: calendar.summary,
    calendarColor: calendar.backgroundColor || '',
    calendarTextColor: calendar.foregroundColor || '',
    isRecurring: Boolean(event.recurringEventId || event.recurringEventId === ''),
    recurringEventId: event.recurringEventId || '',
    attendees: Array.isArray(event.attendees) ? event.attendees.map((attendee) => attendee.email).filter(Boolean) : [],
    // Google reports the calendar owner's own answer on the attendee entry flagged `self`.
    declined: Array.isArray(event.attendees)
      && event.attendees.some((attendee) => attendee?.self === true && attendee?.responseStatus === 'declined'),
  };
};

const fetchGoogleCalendarEvents = async ({
  client,
  calendar,
  timeMin,
  timeMax,
}) => {
  const events = [];
  let pageToken = null;

  do {
    const payload = await googleRequest(
      client,
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendar.id)}/events`,
      {
        timeMin,
        timeMax,
        singleEvents: true,
        orderBy: 'startTime',
        maxResults: 2500,
        pageToken: pageToken || undefined,
      },
    );

    events.push(...((payload.items || []).map((event) => normalizeEvent(event, calendar))));
    pageToken = payload.nextPageToken || null;
  } while (pageToken);

  return events;
};

const buildGoogleCalendarErrorSource = (error) => {
  const reconnectRequired = error?.code === 'GOOGLE_RECONNECT_REQUIRED' || error?.response?.data?.error === 'invalid_grant';
  return {
    id: 'google',
    type: 'google',
    name: 'Google Calendar',
    status: 'error',
    error: formatGoogleAuthError(error),
    code: reconnectRequired ? 'signed_out' : explainFetchError(error).code,
    reconnectRequired,
  };
};

const isOfGoogle = ({ sourceId }) => !sourceId;

const createGoogleCalendars = ({ readConfig, saveConfig, withGoogleClient }) => {
  //   previous  what the last read of all calendars has brought
  const fetchGoogleCalendarBundle = async ({ calendars: known = [] } = {}) => {
    const [clientInfo, config] = await Promise.all([withGoogleClient(), readConfig()]);
    if (!clientInfo) {
      return null;
    }

    const { client, account } = clientInfo;
    const calendarList = await googleRequest(client, 'https://www.googleapis.com/calendar/v3/users/me/calendarList');
    const calendars = Array.isArray(calendarList.items) ? calendarList.items.map(summarizeCalendar) : [];

    let selectedCalendarIds = Array.isArray(config.services.google.selectedCalendarIds)
      ? config.services.google.selectedCalendarIds.filter(Boolean)
      : [];

    // The main calendar is chosen once, when an account is new here. Later nobody but the family chooses, also when that is none.
    const isNew = !known.some(isOfGoogle) && !calendars.some(({ id }) => selectedCalendarIds.includes(id));
    const main = calendars.find((calendar) => calendar.primary) || calendars[0];
    if (isNew && main) {
      selectedCalendarIds = [...selectedCalendarIds, main.id];
      await saveConfig((stored) => withSelectedCalendars(stored, selectedCalendarIds), { isQuiet: true });
    }

    const { timeMin, timeMax } = windowFor(config.services.context);
    const selectedCalendars = calendars.filter((calendar) => selectedCalendarIds.includes(calendar.id));
    const eventBuckets = await Promise.all(selectedCalendars.map((calendar) => fetchGoogleCalendarEvents({
      client,
      calendar,
      timeMin,
      timeMax,
    })));

    return {
      connectedEmail: account.email || '',
      calendars,
      selectedCalendarIds,
      events: eventBuckets.flat().sort((left, right) => new Date(left.start) - new Date(right.start)),
      source: {
        id: 'google',
        type: 'google',
        name: 'Google Calendar',
        status: 'ready',
      },
    };
  };

  return { fetchGoogleCalendarBundle };
};

module.exports = { buildGoogleCalendarErrorSource, createGoogleCalendars, withSelectedCalendars };
