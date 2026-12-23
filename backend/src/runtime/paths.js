// Where the backend keeps everything.

const os = require('os');
const path = require('path');

const PROJECT_ROOT = path.join(__dirname, '..', '..', '..');

const readPaths = () => {
  const dataRoot = process.env.MIRRORIAL_DATA_DIR || path.join(os.homedir(), '.config', 'mirrorial');
  const inData = (...names) => path.join(dataRoot, ...names);
  return {
    // MIRRORIAL_CONFIG_PATH lets tests (and unusual installs) keep config.json somewhere else.
    config: process.env.MIRRORIAL_CONFIG_PATH || path.join(PROJECT_ROOT, 'config.json'),
    configExample: path.join(PROJECT_ROOT, 'configs', 'config.json.example'),
    publicUi: path.join(PROJECT_ROOT, 'remote_ui', 'dist'),
    dataRoot,
    secrets: inData('secrets.json'),
    household: inData('household.json'),
    calendarSources: inData('calendar-sources.json'),
    history: inData('history'),
    googleAccount: inData('accounts', 'google-account.json'),
    cache: inData('cache'),
    calendarCache: inData('cache', 'calendar-events.json'),
    briefSeen: inData('cache', 'brief-seen.json'),
    briefLive: inData('cache', 'brief-live.json'),
    briefReadings: inData('cache', 'brief-readings.json'),
    places: inData('cache', 'places.json'),
    travelTimeDebug: inData('cache', 'travel-time-debug.json'),
    geocodeCache: inData('cache', 'geocode.json'),
    routingCache: inData('cache', 'routing.json'),
    displayStatus: inData('cache', 'display-status.json'),
  };
};

module.exports = { readPaths };
