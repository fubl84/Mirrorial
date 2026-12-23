const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeContextRules } = require('../src/brief/rules');
const { normalizeConfig, validateConfigForSave } = require('../src/settings/version1');

test('normalizeConfig preserves module settings after a layout module is removed', () => {
  const normalized = normalizeConfig({
    moduleSettings: {
      home_assistant: {
        enabled: true,
        url: 'http://ha.example:8123',
        token: 'secret-token',
        entityCards: [
          { entityId: 'light.kitchen', icon: 'lightbulb', displayType: 'small' },
        ],
      },
    },
    gridLayout: {
      modules: [],
    },
  });

  assert.equal(normalized.moduleSettings.home_assistant.url, 'http://ha.example:8123');
  assert.equal(normalized.moduleSettings.home_assistant.token, 'secret-token');
  assert.deepEqual(normalized.moduleSettings.home_assistant.entities, ['light.kitchen']);
  assert.equal(normalized.gridLayout.modules.length, 0);
});

test('normalizeConfig migrates legacy layout-only module config into moduleSettings', () => {
  const normalized = normalizeConfig({
    gridLayout: {
      modules: [
        {
          id: 'ha_1',
          type: 'home_assistant',
          x: 0,
          y: 0,
          w: 2,
          h: 2,
          config: {
            enabled: true,
            url: 'http://ha.example:8123',
            token: 'legacy-token',
            entityCards: [
              { entityId: 'sensor.temperature', icon: 'thermometer', displayType: 'medium' },
            ],
          },
        },
      ],
    },
  });

  assert.equal(normalized.moduleSettings.home_assistant.url, 'http://ha.example:8123');
  assert.equal(normalized.moduleSettings.home_assistant.token, 'legacy-token');
  assert.equal(normalized.gridLayout.modules[0].config.url, 'http://ha.example:8123');
  assert.equal(normalized.gridLayout.modules[0].config.token, 'legacy-token');
});

const tilesOf = (entityCards) => normalizeConfig({ moduleSettings: { home_assistant: { entityCards } } }).moduleSettings.home_assistant.entityCards;

test('a tile keeps its own name and its own colour, in the order of the list', () => {
  const cards = [
    { entityId: 'sensor.bedroom', icon: 'thermometer', displayType: 'medium', name: 'Bedroom', color: '#3b82f6' },
    { entityId: 'light.hall', icon: 'auto', displayType: 'small', name: '', color: '' },
    { entityId: 'light.attic', icon: 'auto', displayType: 'small', name: 'Attic', color: '' },
  ];
  assert.deepEqual(tilesOf(cards), cards);
});

test('a broken name or colour counts as none, the tile stays', () => {
  const plain = { entityId: 'light.hall', icon: 'auto', displayType: 'medium', name: '', color: '' };
  for (const broken of [{ name: '   ' }, { name: 5 }, { name: null }, { color: 'red' }, { color: '#12' }, { color: '#12345g' }, { color: 123456 }, { color: {} }]) {
    assert.deepEqual(tilesOf([{ ...plain, ...broken }]), [plain], JSON.stringify(broken));
  }
  assert.equal(tilesOf([{ ...plain, name: '🛋️ '.repeat(100) }])[0].name.length < 200, true);
  assert.equal(tilesOf([{ ...plain, name: 'x'.repeat(100) }])[0].name, 'x'.repeat(40));
});

test('normalizeConfig preserves separate portrait and landscape layouts', () => {
  const normalized = normalizeConfig({
    gridLayouts: {
      portrait: {
        template: 'portrait_focus',
        columns: 4,
        rows: 8,
        gap: 16,
        modules: [{ id: 'clock_portrait', type: 'clock', x: 0, y: 0, w: 2, h: 2 }],
      },
      landscape: {
        template: 'landscape_dashboard',
        columns: 6,
        rows: 4,
        gap: 16,
        modules: [{ id: 'clock_landscape', type: 'clock', x: 0, y: 0, w: 2, h: 2 }],
      },
    },
  });

  assert.equal(normalized.gridLayouts.portrait.modules[0].id, 'clock_portrait');
  assert.equal(normalized.gridLayouts.landscape.modules[0].id, 'clock_landscape');
  assert.equal(normalized.gridLayout.modules[0].id, 'clock_portrait');
});

test('normalizeConfig keeps shared travel time module settings and applies them to layout modules', () => {
  const normalized = normalizeConfig({
    moduleSettings: {
      travel_time: {
        items: [
          {
            id: 'route_1',
            label: 'Office',
            originType: 'custom',
            originAddress: 'Lindenallee 7, Hamburg, Germany',
            destinationType: 'custom',
            destinationAddress: 'Beispielweg 3, Hamburg, Germany',
            mode: 'car',
          },
        ],
      },
    },
    gridLayout: {
      modules: [
        {
          id: 'travel_1',
          type: 'travel_time',
          x: 0,
          y: 0,
          w: 2,
          h: 2,
          config: {},
        },
      ],
    },
  });

  assert.equal(normalized.moduleSettings.travel_time.items.length, 1);
  assert.equal(normalized.gridLayout.modules[0].config.items.length, 1);
  assert.equal(normalized.gridLayout.modules[0].config.items[0].label, 'Office');
});

test('normalizeConfig preserves structured event hint fields and migrates legacy additional info', () => {
  const normalized = normalizeConfig({
    services: {
      context: {
        eventHintRules: [
          {
            id: 'hint_1',
            keywords: ['Klinik am Park'],
            category: 'medical',
            additionalInfo: 'Bring insurance card.',
            weatherRule: 'warn_rain',
            alternativeTransportOptions: [
              {
                id: 'alt_1',
                label: 'MOIA',
                showPolicy: 'always',
                reminderText: 'Denk daran, das MOIA vorzubestellen!',
              },
            ],
          },
        ],
      },
    },
  });

  const [rule] = normalized.services.context.eventHintRules;
  assert.equal(rule.prepNotes, 'Bring insurance card.');
  assert.equal(rule.weatherRule, 'warn_rain');
  assert.equal(rule.alternativeTransportOptions[0].label, 'MOIA');
  assert.equal(rule.alternativeTransportOptions[0].reminderText, 'Denk daran, das MOIA vorzubestellen!');
});

test('normalizeConfig merges travel settings into legacy transport and routing compatibility blocks', () => {
  const normalized = normalizeConfig({
    services: {
      travel: {
        enabled: true,
        transportProvider: 'aviationstack',
        routingProvider: 'openrouteservice',
        routingBaseUrl: 'https://api.openrouteservice.org',
        routingProfile: 'cycling-regular',
        homeAirport: 'HAM',
        closestTrainStation: 'Hamburg Hbf',
        closestBusStation: 'Beispielplatz',
        closestTubeStation: 'Beispielring',
        refreshMinutes: 45,
      },
    },
  });

  assert.equal(normalized.services.travel.transportProvider, 'aviationstack');
  assert.equal(normalized.services.transport.provider, 'aviationstack');
  assert.equal(normalized.services.routing.provider, 'openrouteservice');
  assert.equal(normalized.services.routing.baseUrl, 'https://api.openrouteservice.org');
  assert.equal(normalized.services.routing.profile, 'cycling-regular');
  assert.equal(normalized.services.transport.homeAirport, 'HAM');
  assert.equal(normalized.services.transport.homeStation, 'Hamburg Hbf');
  assert.equal(normalized.services.travel.closestBusStation, 'Beispielplatz');
  assert.equal(normalized.services.travel.closestTubeStation, 'Beispielring');
  assert.equal(normalized.services.routing.refreshMinutes, 45);
});

test('normalizeConfig allows travel routing base URL to be cleared without restoring legacy routing baseUrl', () => {
  const normalized = normalizeConfig({
    services: {
      routing: {
        baseUrl: 'jonas@example.org',
      },
      travel: {
        routingProvider: 'openrouteservice',
        routingBaseUrl: '',
      },
    },
  });

  assert.equal(normalized.services.travel.routingBaseUrl, '');
  assert.equal(normalized.services.routing.baseUrl, '');
});

test('normalizeConfig migrates legacy context refresh hours into shared refresh minutes', () => {
  const normalized = normalizeConfig({
    services: {
      context: {
        refreshHours: 2,
      },
      llm: {
        refreshHours: 6,
      },
    },
  });

  assert.equal(normalized.services.context.refreshMinutes, 120);
  assert.equal('refreshHours' in normalized.services.context, false);
  assert.equal('refreshHours' in normalized.services.llm, false);
});

test('normalizeConfig migrates legacy google_routes provider into the new travel google flags', () => {
  const normalized = normalizeConfig({
    services: {
      routing: {
        provider: 'google_routes',
      },
    },
  });

  assert.equal(normalized.services.travel.routingProvider, 'none');
  assert.equal(normalized.services.travel.googleRoutesEnabled, true);
  assert.equal(normalized.services.travel.googleRoutesForAllModes, true);
  assert.equal(normalized.services.routing.provider, 'none');
  assert.equal(normalized.services.routing.googleRoutesEnabled, true);
});

test('validateConfigForSave rejects an invalid LLM base URL', () => {
  assert.throws(
    () => validateConfigForSave(normalizeConfig({
      services: {
        llm: {
          baseUrl: 'jonas@example.org',
        },
      },
    })),
    /LLM Base URL must be a full http:\/\/ or https:\/\/ URL, or empty\./,
  );
});

test('validateConfigForSave allows empty and valid service base URLs', () => {
  const normalized = validateConfigForSave(normalizeConfig({
    services: {
      llm: {
        baseUrl: 'http://127.0.0.1:11434/v1',
      },
      travel: {
        routingBaseUrl: '',
      },
    },
  }));

  assert.equal(normalized.services.llm.baseUrl, 'http://127.0.0.1:11434/v1');
  assert.equal(normalized.services.travel.routingBaseUrl, '');
});

test('normalizeContextRules accepts arrays and newline/comma strings, trims and de-duplicates', () => {
  assert.deepEqual(normalizeContextRules({ alwaysShow: ' Anna \nanna\n,Bob, x' }).alwaysShow, ['Anna', 'Bob']);
  assert.deepEqual(normalizeContextRules(null), { alwaysShow: [], neverShow: [], routineHints: [] });
  assert.equal(normalizeContextRules({ neverShow: 'y'.repeat(61) }).neverShow.length, 0);
});
