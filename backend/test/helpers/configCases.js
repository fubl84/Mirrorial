const fs = require('fs');
const path = require('path');

// Inputs for the config characterization test. Each is a config as it could be found on a device: empty, the
// shipped example, older shapes (layout-only module settings, refreshHours), and odd values.
// The shipped example names Home Assistant as it is called in many homes. A test must not meet a real one, so here it has a name
// that cannot exist.
const shipped = fs.readFileSync(path.join(__dirname, '../../../configs/config.json.example'), 'utf8');
const example = JSON.parse(shipped.replaceAll('homeassistant.local', 'ha.example'));
// Until version 2 it had two invented tiles, so many mirrors have them.
const TILES = {
  entities: ['sensor.temperature', 'light.living_room'],
  entityCards: [{ entityId: 'sensor.temperature', icon: 'thermometer', displayType: 'medium' }, { entityId: 'light.living_room', icon: 'lightbulb', displayType: 'small' }],
};
[example.moduleSettings.home_assistant, example.gridLayout.modules.find(({ type }) => type === 'home_assistant').config].forEach((settings) => Object.assign(settings, structuredClone(TILES)));

const cases = {
  empty: {},
  example,
  legacyRefreshHours: { services: { context: { refreshHours: 3 }, llm: { refreshHours: 2 } } },
  legacyLayoutOnlyModule: {
    gridLayout: {
      template: 'landscape',
      columns: 6,
      rows: 4,
      modules: [{ id: 'clock_1', type: 'clock', x: 1, y: 1, w: 2, h: 1, config: { format: '12h', showSeconds: true } }],
    },
  },
  rotatorWithChildren: {
    gridLayout: {
      modules: [{
        id: 'rot', type: 'module_rotator', x: 1, y: 1, w: 3, h: 2,
        config: { animation: 'fade', modules: [{ id: 'w1', type: 'weather', config: { location: 'Berlin' } }, { id: 'bad', type: 'not_a_type' }] },
      }],
    },
  },
  llmOddValues: {
    services: {
      llm: { baseUrl: '  http://127.0.0.1:11434  ', timeoutSeconds: 5000, pipeline: 'something' },
      travel: { routingBaseUrl: '  https://example.org/ors  ', refreshMinutes: 'abc' },
    },
  },
  llmLegacyPipeline: { services: { llm: { pipeline: 'legacy', timeoutSeconds: 1 } } },
  contextRules: {
    services: {
      context: {
        rules: { alwaysShow: ['Lena', 'lena', ' ', 'x'], neverShow: 'Spam\nSpam,Newsletter', routineHints: null },
        eventHintRules: [
          { id: 'r1', matchKeywords: ['physio'], category: 'medical', arriveEarlyMinutes: '10', transportMode: 'bike', weatherRule: 'warn_rain', prepNotes: ' bring card ' },
          { id: 'r2', category: 'nonsense', transportMode: 'rocket', weatherRule: 'always', originType: 'moon' },
          'not an object',
          null,
        ],
      },
    },
  },
  homeAssistantEntities: {
    moduleSettings: {
      home_assistant: { url: 'http://ha.example:8123', entities: ['light.kitchen', { entityId: ' sensor.temp ', icon: 'thermo', displayType: 'large' }, '', 42, null] },
    },
  },
  homeAssistantTiles: {
    moduleSettings: {
      home_assistant: {
        url: 'http://ha.example:8123',
        entityCards: [
          { entityId: 'sensor.bedroom_temperature', icon: 'thermometer', displayType: 'medium', name: '  Bed\n room ', color: '#3B82F6' },
          { entityId: 'light.hall', name: '', color: '' },
          { entityId: 'light.hall', name: 'A second time' },
          { entityId: 'switch.coffee', name: { de: 'Kaffee' }, color: 'blue' },
          { entityId: 'lock.door', name: 7, color: ['#ffffff'] },
        ],
      },
    },
  },
  twoLayouts: {
    gridLayouts: {
      portrait: { columns: 4, rows: 8, modules: [{ id: 'a', type: 'calendar', x: 1, y: 1, w: 4, h: 3, config: { maxItems: 9 } }] },
      landscape: { columns: 8, rows: 4, modules: [{ id: 'b', type: 'daily_brief', x: 1, y: 1, w: 4, h: 2, config: {} }] },
    },
  },
  // Hand-edited files. Some of these make normalizeConfig throw today ("services": null does); the snapshot
  // records that too, so a refactor cannot change it unnoticed.
  garbageSystem: { system: 'oops' },
  garbageServicesNull: { services: null },
  garbageModuleSettings: { moduleSettings: [1, 2] },
  garbageGridLayout: { gridLayout: 'nope' },
  garbageGridLayouts: { gridLayouts: 7 },
  garbageTheme: { theme: false },
};

module.exports = { cases };
