// The connection to a Google account: what is stored of it, whether it still works, and a client that speaks for it.

const fs = require('fs-extra');
const { OAuth2Client } = require('google-auth-library');
const { writeJsonFileAtomic } = require('../runtime/atomicWrite');
const { readJsonIfExists } = require('../runtime/files');

const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
];

const decodeJwtPayload = (token) => {
  if (!token || typeof token !== 'string') {
    return null;
  }

  const parts = token.split('.');
  if (parts.length < 2) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch (error) {
    return null;
  }
};

const inferGoogleEmailFromTokens = (tokens = {}) => {
  const payload = decodeJwtPayload(tokens.id_token);
  return typeof payload?.email === 'string' ? payload.email : '';
};

const inferGoogleEmailFromCalendars = (calendars = []) => {
  const primaryCalendar = calendars.find((calendar) => calendar.primary && typeof calendar.id === 'string' && calendar.id.includes('@'));
  if (primaryCalendar) {
    return primaryCalendar.id;
  }

  const fallbackCalendar = calendars.find((calendar) => typeof calendar.id === 'string' && calendar.id.includes('@'));
  return fallbackCalendar?.id || '';
};

const formatGoogleAuthError = (error) => {
  const responseData = error?.response?.data;
  if (error?.code === 'GOOGLE_RECONNECT_REQUIRED') {
    return error.message;
  }
  if (responseData?.error === 'invalid_grant') {
    return 'Google Calendar authorization expired or was revoked. Reconnect Google Calendar.';
  }
  if (typeof responseData?.error_description === 'string' && responseData.error_description.trim()) {
    return responseData.error_description.trim();
  }
  if (typeof responseData?.error?.message === 'string' && responseData.error.message.trim()) {
    return responseData.error.message.trim();
  }
  if (typeof responseData?.error === 'string' && responseData.error.trim()) {
    return responseData.error.trim();
  }
  if (typeof error?.message === 'string' && error.message.trim()) {
    return error.message.trim();
  }
  return 'Google authentication failed.';
};

const getGoogleRefreshTokenExpiresAt = (account = null) => {
  const seconds = Number(account?.tokens?.refresh_token_expires_in);
  const connectedAt = new Date(account?.connectedAt || 0).getTime();
  if (!Number.isFinite(seconds) || seconds <= 0 || !Number.isFinite(connectedAt) || connectedAt <= 0) {
    return null;
  }

  return new Date(connectedAt + (seconds * 1000)).toISOString();
};

const getGoogleAccessTokenExpiresAt = (account = null) => {
  const expiryDate = Number(account?.tokens?.expiry_date);
  if (!Number.isFinite(expiryDate) || expiryDate <= 0) {
    return null;
  }

  return new Date(expiryDate).toISOString();
};

// `needsReconnect` is about an account that is there. Without one nobody has to sign in again.
const buildGoogleTokenStatus = (account = null, now = Date.now()) => {
  const tokens = account?.tokens || {};
  const refreshTokenExpiresAt = getGoogleRefreshTokenExpiresAt(account);
  const accessTokenExpiresAt = getGoogleAccessTokenExpiresAt(account);
  const refreshTokenExpired = Boolean(refreshTokenExpiresAt && new Date(refreshTokenExpiresAt).getTime() <= now);
  const accessTokenExpired = Boolean(accessTokenExpiresAt && new Date(accessTokenExpiresAt).getTime() <= now);
  const hasRefreshToken = Boolean(tokens.refresh_token);
  const hasAccessToken = Boolean(tokens.access_token);
  const hasUsableAccessToken = hasAccessToken && !accessTokenExpired;
  const needsReconnect = Boolean(account) && (refreshTokenExpired || (!hasRefreshToken && !hasUsableAccessToken));

  return {
    hasRefreshToken,
    hasAccessToken,
    accessTokenExpiresAt,
    refreshTokenExpiresAt,
    refreshTokenExpired,
    needsReconnect,
    statusReason: needsReconnect
      ? (refreshTokenExpired ? 'refresh_token_expired' : 'missing_refresh_token')
      : (account ? 'ready' : 'not_connected'),
  };
};

const assertGoogleTokenUsable = (account) => {
  const tokenStatus = buildGoogleTokenStatus(account);
  if (!tokenStatus.needsReconnect) {
    return tokenStatus;
  }

  const error = new Error(tokenStatus.statusReason === 'refresh_token_expired'
    ? 'Google Calendar authorization expired. Reconnect Google Calendar.'
    : 'Google Calendar authorization is incomplete. Reconnect Google Calendar.');
  error.code = 'GOOGLE_RECONNECT_REQUIRED';
  error.tokenStatus = tokenStatus;
  throw error;
};

// What whoever set up the device has fixed there. It goes before what is in the settings.
const onDevice = () => ({
  clientId: Boolean(process.env.GOOGLE_CLIENT_ID),
  clientSecret: Boolean(process.env.GOOGLE_CLIENT_SECRET),
  redirectUri: Boolean(process.env.GOOGLE_REDIRECT_URI),
});

const createGoogleClient = (settings) => new OAuth2Client(settings.clientId, settings.clientSecret, settings.redirectUri);

const createGoogleAccount = ({ paths, ensureRuntimePaths, readConfig, readSecrets }) => {
  const getGoogleSettings = async (req = null) => {
    const [config, secrets] = await Promise.all([readConfig(), readSecrets()]);
    const derivedRedirectUri = req ? `${req.protocol}://${req.get('host')}/api/auth/google/callback` : '';
    const settings = {
      clientId: process.env.GOOGLE_CLIENT_ID || config.services.google.clientId || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || secrets.google.clientSecret || '',
      redirectUri: process.env.GOOGLE_REDIRECT_URI || config.services.google.redirectUri || derivedRedirectUri,
    };

    return { config, secrets, settings };
  };

  const getStoredGoogleAccount = async () => readJsonIfExists(paths.googleAccount, null);

  const writeGoogleAccount = async (account) => {
    await ensureRuntimePaths();
    await writeJsonFileAtomic(paths.googleAccount, account, { spaces: 2, mode: 0o600 });
    await fs.chmod(paths.googleAccount, 0o600).catch(() => {});
  };

  const deleteGoogleAccount = async () => {
    await fs.remove(paths.googleAccount);
  };

  const withGoogleClient = async () => {
    const [{ settings }, account] = await Promise.all([getGoogleSettings(), getStoredGoogleAccount()]);

    // The address for the way back only counts while somebody signs in.
    if (!account || !settings.clientId || !settings.clientSecret) {
      return null;
    }

    assertGoogleTokenUsable(account);

    const client = createGoogleClient(settings);
    client.setCredentials(account.tokens || {});
    client.on('tokens', (tokens) => {
      const mergedTokens = {
        ...(account.tokens || {}),
        ...(tokens || {}),
      };
      if (!tokens.refresh_token && account.tokens?.refresh_token) {
        mergedTokens.refresh_token = account.tokens.refresh_token;
      }
      void writeGoogleAccount({
        ...account,
        tokenUpdatedAt: new Date().toISOString(),
        tokens: mergedTokens,
      }).catch((error) => {
        console.error('Failed to persist refreshed Google token:', error.message);
      });
    });
    return { client, account };
  };

  return { deleteGoogleAccount, getGoogleSettings, getStoredGoogleAccount, withGoogleClient, writeGoogleAccount };
};

module.exports = {
  CALENDAR_SCOPES,
  buildGoogleTokenStatus,
  createGoogleAccount,
  createGoogleClient,
  formatGoogleAuthError,
  inferGoogleEmailFromCalendars,
  inferGoogleEmailFromTokens,
  onDevice,
};
