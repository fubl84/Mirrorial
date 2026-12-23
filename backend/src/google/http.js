// Signing in to Google, and the choice of its calendars.

const {
  answerWithError, createExpiringStore, getUrlOrigin,
} = require('../security');
const {
  CALENDAR_SCOPES,
  buildGoogleTokenStatus,
  createGoogleClient,
  formatGoogleAuthError,
  inferGoogleEmailFromCalendars,
  inferGoogleEmailFromTokens,
  onDevice,
} = require('./account');
const { withSelectedCalendars } = require('./calendars');

const escapeHtml = (value) => `${value ?? ''}`
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

// JSON that is safe inside an inline <script>: "<" can never close the tag, U+2028/2029 cannot break the literal.
const serializeForInlineScript = (value) => JSON.stringify(value)
  .replace(/</g, '\\u003c')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

// The page that opened the window has better words for a code. These are for a window that has lost its page.
const WORDS = {
  en: {
    works: ['Google is connected', 'You can close this window now.'],
    failed: 'Google is not connected',
    not_set_up: 'The client ID, the client secret or the address for the way back is missing. Enter them on the page first.',
    expired: 'This took too long, or the link was used before. Start again on the page.',
    cancelled: 'Google did not get your permission. Start again on the page.',
    client: 'Google does not know this client ID with this client secret. Check both on the page.',
    failed_at_google: 'Google did not finish the sign-in. Try again on the page.',
  },
  de: {
    works: ['Google ist verbunden', 'Du kannst dieses Fenster jetzt schließen.'],
    failed: 'Google ist nicht verbunden',
    not_set_up: 'Die Client-ID, der Clientschlüssel oder die Adresse für den Rückweg fehlt. Trag sie zuerst auf der Seite ein.',
    expired: 'Das hat zu lange gedauert, oder der Link wurde schon benutzt. Fang auf der Seite noch einmal an.',
    cancelled: 'Google hat deine Erlaubnis nicht bekommen. Fang auf der Seite noch einmal an.',
    client: 'Google kennt diese Client-ID mit diesem Clientschlüssel nicht. Prüfe beide auf der Seite.',
    failed_at_google: 'Google hat die Anmeldung nicht beendet. Versuch es auf der Seite noch einmal.',
  },
};
const languageOf = (value) => (value === 'de' ? 'de' : 'en');

//   code  what went wrong, one of WORDS. '' when it worked
const buildAuthPopupHtml = ({
  code = '', email = '', origin = '', language = 'en',
}) => {
  const words = WORDS[language];
  const [title, text] = code ? [words.failed, words[code]] : words.works;
  return `
<!doctype html>
<html lang="${language}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <style>
      body { font-family: Arial, sans-serif; background: #0f172a; color: #e2e8f0; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
      .card { max-width: 420px; padding: 24px; border-radius: 16px; background: #111827; box-shadow: 0 20px 45px rgba(15, 23, 42, 0.45); }
      h1 { margin: 0 0 12px; font-size: 20px; }
      p { margin: 0; line-height: 1.5; color: #cbd5e1; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(text)}</p>
    </div>
    <script>
      // Only report back to the origin that started the flow. Without a known origin nothing is posted.
      var targetOrigin = ${serializeForInlineScript(origin)};
      if (window.opener && targetOrigin) {
        window.opener.postMessage(${serializeForInlineScript({ type: 'mirrorial-google-auth', success: !code, payload: code ? { code } : { email } })}, targetOrigin);
      }
      // What went wrong stays to be read when no page is there to say it.
      if (${!code} || (window.opener && targetOrigin)) window.setTimeout(function () { window.close(); }, 350);
    </script>
  </body>
</html>`;
};

// Only what a person can put right has words of its own.
const codeOfGoogleError = (error) => (error?.response?.data?.error === 'invalid_client' ? 'client' : 'failed_at_google');

// Authenticated step: a browser popup cannot send an Authorization header, so the remote UI first asks
// for a one-time ticket (valid 60 s) and opens the popup with it. The access token never appears in a URL.
const resolveRequestOrigin = (req) => {
  const headerOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  return getUrlOrigin(headerOrigin) || `${req.protocol}://${req.get('host')}`;
};

const registerGoogleRoutes = (app, {
  deleteGoogleAccount, getGoogleSettings, getStoredGoogleAccount, loadCalendarCache, saveConfig, syncCalendarData, writeGoogleAccount,
}) => {
  const GOOGLE_AUTH_STATES = createExpiringStore({ ttlMs: 10 * 60000 });
  const GOOGLE_AUTH_TICKETS = createExpiringStore({ ttlMs: 60000 });

  app.post('/api/auth/google/init', (req, res) => {
    // The popup reports back to the origin that started the flow, never to '*'.
    const ticket = GOOGLE_AUTH_TICKETS.issue({ origin: resolveRequestOrigin(req), language: languageOf(req.body?.language) });
    res.json({ ticket, startPath: `/api/auth/google/start?ticket=${ticket}` });
  });

  app.get('/api/auth/google/start', async (req, res) => {
    const ticket = GOOGLE_AUTH_TICKETS.take(typeof req.query.ticket === 'string' ? req.query.ticket : '');
    if (!req.auth?.authenticated && !ticket) return res.status(401).send(buildAuthPopupHtml({ code: 'expired' }));
    const opener = ticket ?? { origin: resolveRequestOrigin(req), language: 'en' };
    try {
      const { settings } = await getGoogleSettings(req);
      if (!settings.clientId || !settings.clientSecret || !settings.redirectUri) {
        return res.status(400).send(buildAuthPopupHtml({ ...opener, code: 'not_set_up' }));
      }
      return res.redirect(createGoogleClient(settings).generateAuthUrl({
        access_type: 'offline',
        prompt: 'consent',
        scope: CALENDAR_SCOPES,
        state: GOOGLE_AUTH_STATES.issue(opener),
      }));
    } catch (error) {
      console.error('[google] The sign-in did not start:', error.message);
      return res.status(500).send(buildAuthPopupHtml({ ...opener, code: 'failed_at_google' }));
    }
  });

  app.get('/api/auth/google/callback', async (req, res) => {
    const { code, error: refusal, state } = req.query;
    // `take` makes the state single-use and enforces the 10 minute expiry.
    const opener = typeof state === 'string' ? GOOGLE_AUTH_STATES.take(state) : null;
    if (!opener || (!code && !refusal)) return res.status(400).send(buildAuthPopupHtml({ ...opener, code: 'expired' }));
    if (!code) return res.status(400).send(buildAuthPopupHtml({ ...opener, code: 'cancelled' }));
    try {
      const { settings } = await getGoogleSettings(req);
      const client = createGoogleClient(settings);
      const { tokens } = await client.getToken(code);

      const existingAccount = await getStoredGoogleAccount();
      const account = {
        email: '', connectedAt: new Date().toISOString(), scopes: CALENDAR_SCOPES, tokens: { refresh_token: existingAccount?.tokens?.refresh_token, ...tokens },
      };
      const initialEmail = inferGoogleEmailFromTokens(account.tokens);
      await writeGoogleAccount({ ...account, email: initialEmail });

      const calendarCache = await syncCalendarData();
      const email = initialEmail || inferGoogleEmailFromCalendars(calendarCache?.calendars || []);
      if (email && email !== initialEmail) await writeGoogleAccount({ ...account, email });
      return res.send(buildAuthPopupHtml({ ...opener, email }));
    } catch (error) {
      console.error('[google] The sign-in failed:', formatGoogleAuthError(error));
      return res.status(500).send(buildAuthPopupHtml({ ...opener, code: codeOfGoogleError(error) }));
    }
  });

  app.get('/api/auth/google/status', async (req, res) => {
    try {
      const [{ config, settings }, account, calendarCache] = await Promise.all([
        getGoogleSettings(req),
        getStoredGoogleAccount(),
        loadCalendarCache(),
      ]);
      const tokenStatus = buildGoogleTokenStatus(account);

      res.json({
        connected: Boolean(account?.tokens && !tokenStatus.needsReconnect),
        email: account?.email || '',
        clientConfigured: Boolean(settings.clientId && settings.clientSecret),
        redirectUri: settings.redirectUri,
        onDevice: onDevice(),
        selectedCalendarIds: calendarCache.selectedCalendarIds || config.services.google.selectedCalendarIds,
        lastSyncedAt: calendarCache.syncedAt,
        tokenStatus,
        needsReconnect: tokenStatus.needsReconnect,
        statusReason: tokenStatus.statusReason,
      });
    } catch (error) {
      answerWithError(res, 'Failed to read Google auth status', error);
    }
  });

  app.post('/api/auth/google/disconnect', async (req, res) => {
    try {
      await deleteGoogleAccount();
      await syncCalendarData();
      res.json({ success: true });
    } catch (error) {
      answerWithError(res, 'Failed to disconnect Google account', error);
    }
  });

  // As they were read the last time. The mirror reads them by itself every few minutes and after the sign-in.
  app.get('/api/google/calendars', async (req, res) => {
    try {
      const [account, cache] = await Promise.all([getStoredGoogleAccount(), loadCalendarCache()]);
      if (!account) {
        return res.status(404).json({ error: 'Google account is not connected.' });
      }
      const googleSource = (cache.sources || []).find((source) => source?.id === 'google');
      if (googleSource?.status === 'error') {
        return res.status(401).json({
          error: 'Google Calendar sync failed',
          details: googleSource.error,
          reconnectRequired: googleSource.reconnectRequired === true,
        });
      }
      return res.json({
        calendars: (cache.calendars || []).filter((calendar) => !calendar.sourceId),
        selectedCalendarIds: cache.selectedCalendarIds,
        lastSyncedAt: cache.syncedAt,
      });
    } catch (error) {
      return answerWithError(res, 'Failed to fetch calendars', error);
    }
  });

  app.post('/api/google/calendars/select', async (req, res) => {
    try {
      const { selectedCalendarIds } = req.body;
      if (!Array.isArray(selectedCalendarIds)) {
        return res.status(400).json({ error: 'selectedCalendarIds must be an array.' });
      }

      await saveConfig((stored) => withSelectedCalendars(stored, selectedCalendarIds.filter(Boolean)));
      const cache = await syncCalendarData();
      return res.json({
        success: true,
        calendars: cache?.calendars || [],
        selectedCalendarIds: cache?.selectedCalendarIds || [],
      });
    } catch (error) {
      return answerWithError(res, 'Failed to save calendar selection', error);
    }
  });
};

module.exports = { registerGoogleRoutes };
