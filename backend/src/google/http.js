// Signing in to Google, and the choice of its calendars.

const { createExpiringStore, getUrlOrigin, safeDetails, statusFor } = require('../security');
const {
  CALENDAR_SCOPES,
  buildGoogleTokenStatus,
  createGoogleClient,
  formatGoogleAuthError,
  inferGoogleEmailFromCalendars,
  inferGoogleEmailFromTokens,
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

const buildAuthPopupHtml = ({ success, payload, targetOrigin = '' }) => `
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Mirrorial Google Auth</title>
    <style>
      body { font-family: Arial, sans-serif; background: #0f172a; color: #e2e8f0; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
      .card { max-width: 420px; padding: 24px; border-radius: 16px; background: #111827; box-shadow: 0 20px 45px rgba(15, 23, 42, 0.45); }
      h1 { margin: 0 0 12px; font-size: 20px; }
      p { margin: 0; line-height: 1.5; color: #cbd5e1; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${success ? 'Google account connected' : 'Google connection failed'}</h1>
      <p>${success ? 'You can close this window now.' : escapeHtml(payload?.error)}</p>
    </div>
    <script>
      // Only report back to the origin that started the flow. Without a known origin nothing is posted.
      var targetOrigin = ${serializeForInlineScript(targetOrigin || '')};
      if (window.opener && targetOrigin) {
        window.opener.postMessage(${serializeForInlineScript({
          type: 'mirrorial-google-auth',
          success,
          payload,
        })}, targetOrigin);
      }
      window.setTimeout(function () { window.close(); }, 350);
    </script>
  </body>
</html>`;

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
    const ticket = GOOGLE_AUTH_TICKETS.issue({ origin: resolveRequestOrigin(req) });
    res.json({ ticket, startPath: `/api/auth/google/start?ticket=${ticket}` });
  });

  app.get('/api/auth/google/start', async (req, res) => {
    let popupOrigin = '';
    try {
      const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : '';
      const ticketData = GOOGLE_AUTH_TICKETS.take(ticket);
      if (!req.auth?.authenticated && !ticketData) {
        return res.status(401).send(buildAuthPopupHtml({
          success: false,
          payload: { error: 'This sign-in link expired. Start the Google connection again from the Mirrorial remote UI.' },
        }));
      }
      popupOrigin = ticketData?.origin || resolveRequestOrigin(req);

      const { settings } = await getGoogleSettings(req);
      if (!settings.clientId || !settings.clientSecret || !settings.redirectUri) {
        return res.status(400).send(buildAuthPopupHtml({
          targetOrigin: popupOrigin,
          success: false,
          payload: {
            error: 'Google OAuth is not configured yet. Save client ID, client secret, and redirect URI first.',
          },
        }));
      }

      const state = GOOGLE_AUTH_STATES.issue({ origin: popupOrigin });

      const client = createGoogleClient(settings);
      const url = client.generateAuthUrl({
        access_type: 'offline',
        prompt: 'consent',
        scope: CALENDAR_SCOPES,
        state,
      });

      return res.redirect(url);
    } catch (error) {
      return res.status(500).send(buildAuthPopupHtml({
        targetOrigin: popupOrigin,
        success: false,
        payload: { error: safeDetails(error) },
      }));
    }
  });

  app.get('/api/auth/google/callback', async (req, res) => {
    let popupOrigin = '';
    try {
      const { code, state } = req.query;
      // `take` makes the state single-use and enforces the 10 minute expiry.
      const stateData = typeof state === 'string' ? GOOGLE_AUTH_STATES.take(state) : null;
      if (!code || !stateData) {
        return res.status(400).send(buildAuthPopupHtml({
          targetOrigin: popupOrigin,
          success: false,
          payload: { error: 'Google auth callback is missing a valid state or code. Start the connection again.' },
        }));
      }
      popupOrigin = stateData.origin || '';
      const { settings } = await getGoogleSettings(req);
      const client = createGoogleClient(settings);
      const tokenResponse = await client.getToken(code);
      client.setCredentials(tokenResponse.tokens);

      const existingAccount = await getStoredGoogleAccount();
      const mergedTokens = {
        ...(existingAccount?.tokens || {}),
        ...(tokenResponse.tokens || {}),
      };
      const initialEmail = inferGoogleEmailFromTokens(mergedTokens);

      await writeGoogleAccount({
        email: initialEmail,
        connectedAt: new Date().toISOString(),
        scopes: CALENDAR_SCOPES,
        tokens: mergedTokens,
      });

      const calendarCache = await syncCalendarData();
      const email = initialEmail || inferGoogleEmailFromCalendars(calendarCache?.calendars || []);

      if (email && email !== initialEmail) {
        await writeGoogleAccount({
          email,
          connectedAt: new Date().toISOString(),
          scopes: CALENDAR_SCOPES,
          tokens: mergedTokens,
        });
      }

      return res.send(buildAuthPopupHtml({
        targetOrigin: popupOrigin,
        success: true,
        payload: { email },
      }));
    } catch (error) {
      return res.status(500).send(buildAuthPopupHtml({
        targetOrigin: popupOrigin,
        success: false,
        payload: { error: formatGoogleAuthError(error) },
      }));
    }
  });

  app.get('/api/auth/google/status', async (req, res) => {
    try {
      const [{ config, secrets }, account, calendarCache] = await Promise.all([
        getGoogleSettings(req),
        getStoredGoogleAccount(),
        loadCalendarCache(),
      ]);
      const tokenStatus = buildGoogleTokenStatus(account);

      res.json({
        connected: Boolean(account?.tokens && !tokenStatus.needsReconnect),
        email: account?.email || '',
        clientConfigured: Boolean(config.services.google.clientId && secrets.google?.clientSecret),
        redirectUri: config.services.google.redirectUri || `${req.protocol}://${req.get('host')}/api/auth/google/callback`,
        selectedCalendarIds: calendarCache.selectedCalendarIds || config.services.google.selectedCalendarIds,
        lastSyncedAt: calendarCache.syncedAt,
        tokenStatus,
        needsReconnect: tokenStatus.needsReconnect,
        statusReason: tokenStatus.statusReason,
      });
    } catch (error) {
      res.status(statusFor(error)).json({ error: 'Failed to read Google auth status', details: safeDetails(error) });
    }
  });

  app.post('/api/auth/google/disconnect', async (req, res) => {
    try {
      await deleteGoogleAccount();
      await syncCalendarData();
      res.json({ success: true });
    } catch (error) {
      res.status(statusFor(error)).json({ error: 'Failed to disconnect Google account', details: safeDetails(error) });
    }
  });

  app.get('/api/google/calendars', async (req, res) => {
    try {
      const cache = await syncCalendarData();
      if (!cache) {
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
      return res.status(statusFor(error)).json({ error: 'Failed to fetch calendars', details: safeDetails(error) });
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
      return res.status(statusFor(error)).json({ error: 'Failed to save calendar selection', details: safeDetails(error) });
    }
  });
};

module.exports = { registerGoogleRoutes };
