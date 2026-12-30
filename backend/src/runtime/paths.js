// Where the backend keeps everything.

const os = require('os');
const path = require('path');

const PROJECT_ROOT = path.join(__dirname, '..', '..', '..'); // of this version, so it is another one after an update

//   env  the updater has the variables of the backend and not its own (updates/variables.js)
const readPaths = (env = process.env) => {
  const dataRoot = env.MIRRORIAL_DATA_DIR || path.join(os.homedir(), '.config', 'mirrorial');
  const inData = (...names) => path.join(dataRoot, ...names);
  const apps = env.MIRRORIAL_APPS_DIR || path.join(os.homedir(), '.local', 'share', 'mirrorial');
  const inApps = (name) => path.join(apps, name);
  return {
    projectRoot: PROJECT_ROOT,
    // The service names it, because a version from an update lies somewhere else. Tests keep their own.
    config: env.MIRRORIAL_CONFIG_PATH || path.join(PROJECT_ROOT, 'config.json'),
    configExample: path.join(PROJECT_ROOT, 'configs', 'config.json.example'),
    publicUi: path.join(PROJECT_ROOT, 'remote_ui', 'dist'),
    dataRoot,
    secrets: inData('secrets.json'),
    pin: inData('pin.json'),
    pinTries: inData('pin-tries'),
    household: inData('household.json'),
    notes: inData('notes.json'),
    phones: inData('phones.json'),
    phoneNotes: inData('phone-notes.json'),
    calendarSources: inData('calendar-sources.json'),
    history: inData('history'),
    googleAccount: inData('accounts', 'google-account.json'),
    cache: inData('cache'),
    calendarCache: inData('cache', 'calendar-events.json'),
    briefSeen: inData('cache', 'brief-seen.json'),
    briefLive: inData('cache', 'brief-live.json'),
    briefReadings: inData('cache', 'brief-readings.json'),
    places: inData('cache', 'places.json'),
    geocodeCache: inData('cache', 'geocode.json'),
    displayStatus: inData('cache', 'display-status.json'),
    updateQuestion: inData('cache', 'update-question.json'),
    // Where systemd says that the time has come from the internet, see clock.js.
    timeSync: env.MIRRORIAL_TIMESYNC_DIR || '/run/systemd/timesync',
    // The versions of the mirror, see updates/folders.js and updates/change.js.
    apps,
    versions: inApps('versions'),
    download: inApps('download'),
    updateJob: inApps('job.json'),
    updateWanted: inApps('wanted.json'),
    updateUnfinished: inApps('unfinished'),
    updateTrial: inApps('trial'),
    settingsBefore: inApps('settings-before'),
  };
};

module.exports = { readPaths };
