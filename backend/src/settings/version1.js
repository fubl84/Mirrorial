// Everything that turns whatever is in config.json into a complete, safe config object:
// the defaults, the module/layout normalization (including the Home Assistant entity cards and the module
// rotator), the event hint rules, and the checks that run before a config is saved.
//
// Pure functions and constants: no file access. Reading and writing config.json is in config/store.js.
// The exact results are pinned by test/configCharacterization.test.js against test/fixtures/normalizeConfig.snapshot.json.

const { PublicError, assertSafeOutboundUrl } = require('../security');
const { normalizeContextRules } = require('../brief/rules');
const { normalizeEntryRule } = require('../config/entryRule');
const { normalizeFestive } = require('../config/festive');

const SHARED_MODULE_TYPES = new Set(['clock', 'weather', 'home_assistant', 'calendar', 'daily_brief', 'travel_time']);

const DEFAULT_CONTEXT_REFRESH_MINUTES = 180;

const EVENT_HINT_RULE_CATEGORIES = new Set(['generic', 'medical', 'prep', 'travel', 'pickup']);

const EVENT_HINT_RULE_ORIGIN_TYPES = new Set(['home', 'custom', 'saved_place', 'member_work', 'member_school']);

const EVENT_HINT_WEATHER_RULES = new Set(['none', 'warn_rain', 'warn_snow', 'warn_rain_or_snow']);

const EVENT_HINT_ALT_TRANSPORT_POLICIES = new Set(['always', 'bad_weather', 'tight_schedule', 'manual_note']);

const clampLlmTimeoutMs = (value) => Math.min(180000, Math.max(10000, Number(value) || 45000));

const resolveLlmTimeoutMs = (llmConfig = {}) => clampLlmTimeoutMs((Number(llmConfig.timeoutSeconds) || 45) * 1000);

const resolveContextRefreshMinutes = (contextConfig = {}) => {
  const explicitMinutes = Number(contextConfig?.refreshMinutes);
  if (Number.isFinite(explicitMinutes) && explicitMinutes > 0) {
    return Math.round(explicitMinutes);
  }

  const legacyHours = Number(contextConfig?.refreshHours);
  if (Number.isFinite(legacyHours) && legacyHours > 0) {
    return Math.round(legacyHours * 60);
  }

  return DEFAULT_CONTEXT_REFRESH_MINUTES;
};

const buildDefaultModuleConfig = (type) => {
  switch (type) {
    case 'weather':
      return {
        provider: 'open-meteo',
        lat: 52.52,
        lon: 13.41,
        refreshMinutes: 30,
        location: 'Berlin',
        displayName: 'Berlin',
        city: 'Berlin',
        postalCode: '',
        country: 'Germany',
      };
    case 'home_assistant':
      return {
        enabled: false,
        url: '',
        token: '',
        entities: [],
        entityCards: [],
      };
    case 'calendar':
      return {
        maxItems: 5,
        viewMode: 'list',
        daysToShow: 4,
        calendarColors: {},
      };
    case 'daily_brief':
      return {
        maxItems: 3,
        pageSeconds: 10,
      };
    case 'travel_time':
      return {
        items: [],
      };
    default:
      return {};
  }
};

const findModuleByType = (modules, type) => {
  for (const module of Array.isArray(modules) ? modules : []) {
    if (!module || typeof module !== 'object') {
      continue;
    }

    if (module.type === type) {
      return module;
    }

    if (module.type === 'module_rotator') {
      const nestedMatch = findModuleByType(module.config?.modules, type);
      if (nestedMatch) {
        return nestedMatch;
      }
    }
  }

  return null;
};

const DEFAULT_CONFIG = {
  system: {
    fps: 30,
    rotation: 0,
    units: 'metric',
    timezone: 'UTC',
    displayLocale: 'en',
    timeFormat: '24h',
    previewResolution: 'auto',
    backendUrl: 'http://127.0.0.1:3000',
    power: {
      autoShutdownEnabled: false,
      autoShutdownTime: '23:00',
    },
  },
  theme: {
    primaryColor: '#FFFFFF',
    secondaryColor: '#888888',
    accentColor: '#00BCD4',
    fontSizeBase: 16,
    fontFamily: 'Roboto',
  },
  services: {
    google: {
      clientId: '',
      redirectUri: '',
      selectedCalendarIds: [],
    },
    context: {
      refreshMinutes: DEFAULT_CONTEXT_REFRESH_MINUTES,
      tripLookaheadDays: 14,
      birthdayLookaheadDays: 10,
      usefulLocationWhitelist: [],
      eventHintRules: [],
      rules: { alwaysShow: [], neverShow: [], routineHints: [] },
      briefCalendarMode: 'exclude_selected',
      briefIncludedCalendarIds: [],
      briefExcludedCalendarIds: [],
      suppressRoutineRecurringEvents: true,
      signals: {
        travel: true,
        birthdays: true,
        commute: true,
        household: true,
        visitors: true,
        nextEvent: true,
        highlights: true,
      },
    },
    llm: {
      enabled: false,
      provider: 'openai',
      model: 'gpt-6-luna',
      baseUrl: '',
      privacyMode: 'cloud-redacted',
      pipeline: 'dossier',
      timeoutSeconds: 45,
      suppressRoutineRecurringEvents: true,
    },
    transport: {
      enabled: false,
      provider: 'none',
      homeAirport: '',
      homeStation: '',
      refreshMinutes: 30,
    },
    routing: {
      enabled: false,
      provider: 'none',
      baseUrl: '',
      profile: 'driving-car',
      refreshMinutes: 30,
    },
    travel: {
      enabled: false,
      transportProvider: 'none',
      routingProvider: 'none',
      routingBaseUrl: '',
      routingProfile: 'driving-car',
      googleRoutesEnabled: false,
      googleRoutesForAllModes: false,
      refreshMinutes: 30,
      homeAirport: '',
      closestTrainStation: '',
      closestBusStation: '',
      closestTubeStation: '',
    },
  },
  gridLayout: {
    template: 'portrait_focus',
    columns: 4,
    rows: 8,
    gap: 16,
    modules: [],
  },
  gridLayouts: {
    portrait: {
      template: 'portrait_focus',
      columns: 4,
      rows: 8,
      gap: 16,
      modules: [],
    },
    landscape: {
      template: 'landscape_dashboard',
      columns: 6,
      rows: 4,
      gap: 16,
      modules: [],
    },
  },
  moduleSettings: {
    clock: buildDefaultModuleConfig('clock'),
    weather: buildDefaultModuleConfig('weather'),
    home_assistant: buildDefaultModuleConfig('home_assistant'),
    calendar: buildDefaultModuleConfig('calendar'),
    daily_brief: buildDefaultModuleConfig('daily_brief'),
  },
};

const clone = (value) => JSON.parse(JSON.stringify(value));

const deepMerge = (base, override) => {
  if (Array.isArray(base)) {
    return Array.isArray(override) ? override : base;
  }
  if (!base || typeof base !== 'object') {
    return override === undefined ? base : override;
  }
  const result = { ...base };
  const source = override && typeof override === 'object' ? override : {};

  Object.keys(source).forEach((key) => {
    if (Array.isArray(source[key])) {
      result[key] = source[key];
      return;
    }
    // A section that is no object any more ("services": null in a hand-edited file) counts as missing.
    if (base[key] && typeof base[key] === 'object' && !Array.isArray(base[key])) {
      result[key] = deepMerge(base[key], source[key]);
      return;
    }
    result[key] = source[key];
  });

  return result;
};

const MAX_TILE_NAME = 40;

const TILE_COLOR = /^#[0-9a-f]{6}$/;

// What the family has chosen for one tile. '' stands for the name from Home Assistant, and for the standard colours.
const normalizeTileChoices = ({ name, color }) => {
  const ownColor = typeof color === 'string' ? color.trim().toLowerCase() : '';
  return {
    name: typeof name === 'string' ? [...name.replace(/\s+/g, ' ').trim()].slice(0, MAX_TILE_NAME).join('').trim() : '',
    color: TILE_COLOR.test(ownColor) ? ownColor : '',
  };
};

const normalizeHaEntityCard = (entry) => {
  if (typeof entry === 'string') {
    const entityId = entry.trim();
    if (!entityId) {
      return null;
    }
    return {
      entityId,
      icon: 'auto',
      displayType: 'medium',
      ...normalizeTileChoices({}),
    };
  }

  if (!entry || typeof entry !== 'object') {
    return null;
  }

  const entityId = typeof entry.entityId === 'string'
    ? entry.entityId.trim()
    : (typeof entry.id === 'string' ? entry.id.trim() : '');

  if (!entityId) {
    return null;
  }

  const displayType = typeof entry.displayType === 'string' ? entry.displayType.trim().toLowerCase() : 'medium';
  const normalizedDisplayType = ['small', 'medium', 'large'].includes(displayType) ? displayType : 'medium';
  const icon = typeof entry.icon === 'string' && entry.icon.trim() ? entry.icon.trim() : 'auto';

  return {
    entityId,
    icon,
    displayType: normalizedDisplayType,
    ...normalizeTileChoices(entry),
  };
};

const normalizeHomeAssistantModuleConfig = (config = {}) => {
  const legacyEntities = Array.isArray(config.entities) ? config.entities : [];
  const configuredCards = Array.isArray(config.entityCards) ? config.entityCards : [];
  const normalizedCards = (configuredCards.length ? configuredCards : legacyEntities)
    .map((entry) => normalizeHaEntityCard(entry))
    .filter((card, index, cards) => card && cards.findIndex((other) => other?.entityId === card.entityId) === index);

  return {
    ...config,
    enabled: config.enabled !== false,
    url: typeof config.url === 'string' ? config.url : '',
    token: typeof config.token === 'string' ? config.token : '',
    entities: normalizedCards.map((card) => card.entityId),
    entityCards: normalizedCards,
  };
};

// What a settings page sends, with the choices for the tiles that it does not mention. A page that was opened before an update
// does not know names and colours, and would take them away from all tiles with whatever it saves.
const withStoredTileChoices = (config, stored) => {
  const settings = config?.moduleSettings?.home_assistant;
  if (!Array.isArray(settings?.entityCards)) {
    return config;
  }
  const known = new Map(stored.moduleSettings.home_assistant.entityCards.map(({ entityId, name, color }) => [entityId, { name, color }]));
  const entityCards = settings.entityCards.map((card) => (
    card && typeof card === 'object' ? { ...known.get(card.entityId), ...card } : card
  ));
  return { ...config, moduleSettings: { ...config.moduleSettings, home_assistant: { ...settings, entityCards } } };
};

const normalizeSharedModuleConfig = (type, config = {}) => {
  if (type === 'home_assistant') {
    return normalizeHomeAssistantModuleConfig(config);
  }

  const baseConfig = buildDefaultModuleConfig(type);
  const incomingConfig = config && typeof config === 'object' ? config : {};
  return {
    ...baseConfig,
    ...incomingConfig,
  };
};

const normalizeModuleSettings = (moduleSettings = {}, layoutModules = []) => {
  const source = moduleSettings && typeof moduleSettings === 'object' ? moduleSettings : {};
  const normalized = {};

  SHARED_MODULE_TYPES.forEach((type) => {
    const storedConfig = source[type] && typeof source[type] === 'object'
      ? source[type]
      : findModuleByType(layoutModules, type)?.config;
    normalized[type] = normalizeSharedModuleConfig(type, storedConfig);
  });

  return normalized;
};

const ROTATOR_ANIMATION_TYPES = new Set(['swipe', 'blend', 'lift', 'none']);

const ROTATOR_CHILD_TYPES = new Set(['clock', 'weather', 'home_assistant', 'calendar', 'daily_brief', 'travel_time']);

const normalizeRotatorChildModule = (module, index = 0, moduleSettings = null) => {
  const type = ROTATOR_CHILD_TYPES.has(module?.type) ? module.type : 'clock';
  const align = ['stretch', 'start', 'center', 'end'].includes(module?.align) ? module.align : 'stretch';
  const resolvedConfig = moduleSettings?.[type] && SHARED_MODULE_TYPES.has(type)
    ? moduleSettings[type]
    : module?.config;

  return {
    id: typeof module?.id === 'string' && module.id.trim() ? module.id.trim() : `rotator_${type}_${index + 1}`,
    type,
    align,
    config: normalizeSharedModuleConfig(type, resolvedConfig),
  };
};

const normalizeRotatorModuleConfig = (config = {}, moduleSettings = null) => {
  const children = Array.isArray(config.modules) ? config.modules : [];
  const normalizedChildren = children
    .map((module, index) => normalizeRotatorChildModule(module, index, moduleSettings))
    .slice(0, 3);

  return {
    rotationSeconds: Math.min(Math.max(Number(config.rotationSeconds) || 10, 3), 120),
    animation: ROTATOR_ANIMATION_TYPES.has(config.animation) ? config.animation : 'swipe',
    modules: normalizedChildren.length ? normalizedChildren : [normalizeRotatorChildModule({ type: 'clock' }, 0, moduleSettings)],
  };
};

const normalizeLayoutModule = (module, moduleSettings = null) => {
  if (!module || typeof module !== 'object') {
    return module;
  }

  if (module.type === 'module_rotator') {
    return {
      ...module,
      align: 'stretch',
      config: normalizeRotatorModuleConfig(module.config && typeof module.config === 'object' ? module.config : {}, moduleSettings),
    };
  }

  if (SHARED_MODULE_TYPES.has(module.type)) {
    return {
      ...module,
      config: normalizeSharedModuleConfig(
        module.type,
        moduleSettings?.[module.type] && typeof moduleSettings[module.type] === 'object'
          ? moduleSettings[module.type]
          : (module.config && typeof module.config === 'object' ? module.config : {}),
      ),
    };
  }

  return module;
};

const TEMPLATE_ORIENTATION = new Map([
  ['portrait_focus', 'portrait'],
  ['portrait_compact', 'portrait'],
  ['landscape_dashboard', 'landscape'],
]);

const getTemplateOrientation = (templateId) => TEMPLATE_ORIENTATION.get(templateId) || 'portrait';

const normalizeSingleGridLayout = (gridLayout, moduleSettings, fallbackLayout) => {
  const source = gridLayout && typeof gridLayout === 'object' ? gridLayout : fallbackLayout;
  const base = source && typeof source === 'object' ? source : fallbackLayout;

  return {
    template: base.template || fallbackLayout.template,
    columns: Number(base.columns) || fallbackLayout.columns,
    rows: Number(base.rows) || fallbackLayout.rows,
    gap: Number(base.gap) || fallbackLayout.gap,
    modules: Array.isArray(base.modules)
      ? base.modules.map((module) => normalizeLayoutModule(module, moduleSettings))
      : clone(fallbackLayout.modules),
  };
};

const collectGridLayoutModules = (gridLayouts, fallbackGridLayout) => {
  if (gridLayouts && typeof gridLayouts === 'object') {
    const modules = Object.values(gridLayouts).flatMap((layout) => (
      Array.isArray(layout?.modules) ? layout.modules : []
    ));
    if (modules.length) {
      return modules;
    }
  }

  return Array.isArray(fallbackGridLayout?.modules) ? fallbackGridLayout.modules : [];
};

const sanitizeHomeAssistantUrl = (value = '') => value.toString().trim().replace(/\/+$/, '');

const assertOptionalHttpUrl = (value, label) => {
  const normalizedValue = typeof value === 'string' ? value.trim() : '';
  if (!normalizedValue) {
    return;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(normalizedValue);
  } catch (error) {
    throw new PublicError(`${label} must be a full http:// or https:// URL, or empty.`, 400, 'address');
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new PublicError(`${label} must use http:// or https://.`, 400, 'address');
  }

  try {
    assertSafeOutboundUrl(normalizedValue, label);
  } catch (error) {
    throw new PublicError(error.message, 400, 'address');
  }
};

const validateConfigForSave = (config) => {
  assertOptionalHttpUrl(config?.services?.llm?.baseUrl, 'LLM Base URL');
  assertOptionalHttpUrl(config?.services?.travel?.routingBaseUrl, 'OpenRouteService Base URL');
  return config;
};

const normalizeConfig = (rawConfig = {}) => {
  const config = deepMerge(clone(DEFAULT_CONFIG), rawConfig);
  const fallbackGridLayout = config.gridLayout && typeof config.gridLayout === 'object'
    ? config.gridLayout
    : clone(DEFAULT_CONFIG.gridLayout);
  const rawGridLayouts = rawConfig?.gridLayouts && typeof rawConfig.gridLayouts === 'object'
    ? rawConfig.gridLayouts
    : {};
  const legacyOrientation = getTemplateOrientation(rawConfig?.gridLayout?.template || fallbackGridLayout.template);
  const rawLayoutModules = collectGridLayoutModules(rawGridLayouts, fallbackGridLayout);
  const rawModuleSettings = rawConfig?.moduleSettings && typeof rawConfig.moduleSettings === 'object'
    ? rawConfig.moduleSettings
    : {};
  config.moduleSettings = normalizeModuleSettings(rawModuleSettings, rawLayoutModules);
  config.gridLayouts = {
    portrait: normalizeSingleGridLayout(
      rawGridLayouts.portrait || (legacyOrientation === 'portrait' ? fallbackGridLayout : null),
      config.moduleSettings,
      DEFAULT_CONFIG.gridLayouts.portrait,
    ),
    landscape: normalizeSingleGridLayout(
      rawGridLayouts.landscape || (legacyOrientation === 'landscape' ? fallbackGridLayout : null),
      config.moduleSettings,
      DEFAULT_CONFIG.gridLayouts.landscape,
    ),
  };
  config.gridLayout = clone(config.gridLayouts.portrait);

  const calendarModule = getAllModules(config)
    .find((module) => module.type === 'calendar');

  if (calendarModule?.config?.googleClientId && !config.services.google.clientId) {
    config.services.google.clientId = calendarModule.config.googleClientId;
  }

  if (Array.isArray(calendarModule?.config?.calendarIds) && config.services.google.selectedCalendarIds.length === 0) {
    config.services.google.selectedCalendarIds = calendarModule.config.calendarIds;
  }

  const rawTravel = rawConfig?.services?.travel && typeof rawConfig.services.travel === 'object'
    ? rawConfig.services.travel
    : {};
  const hasRawTravelField = (key) => Object.prototype.hasOwnProperty.call(rawTravel, key);
  const transport = config.services.transport || {};
  const routing = config.services.routing || {};
  const legacyGoogleRoutes = rawTravel.routingProvider === 'google_routes' || routing.provider === 'google_routes';
  config.services.travel = {
    ...clone(DEFAULT_CONFIG.services.travel),
    ...rawTravel,
    enabled: rawTravel.enabled ?? Boolean(transport.enabled || routing.enabled),
    transportProvider: hasRawTravelField('transportProvider') ? (rawTravel.transportProvider || 'none') : (transport.provider || 'none'),
    routingProvider: hasRawTravelField('routingProvider')
      ? ((rawTravel.routingProvider === 'google_routes') ? 'none' : (rawTravel.routingProvider || 'none'))
      : ((routing.provider === 'google_routes') ? 'none' : (routing.provider || 'none')),
    routingBaseUrl: hasRawTravelField('routingBaseUrl') ? `${rawTravel.routingBaseUrl || ''}` : (routing.baseUrl || ''),
    routingProfile: hasRawTravelField('routingProfile') ? (rawTravel.routingProfile || 'driving-car') : (routing.profile || 'driving-car'),
    googleRoutesEnabled: hasRawTravelField('googleRoutesEnabled') ? rawTravel.googleRoutesEnabled === true : legacyGoogleRoutes,
    googleRoutesForAllModes: hasRawTravelField('googleRoutesForAllModes') ? rawTravel.googleRoutesForAllModes === true : legacyGoogleRoutes,
    refreshMinutes: Number(rawTravel.refreshMinutes) || Number(routing.refreshMinutes) || Number(transport.refreshMinutes) || 30,
    homeAirport: hasRawTravelField('homeAirport') ? `${rawTravel.homeAirport || ''}` : (transport.homeAirport || ''),
    closestTrainStation: hasRawTravelField('closestTrainStation') ? `${rawTravel.closestTrainStation || ''}` : (transport.homeStation || ''),
    closestBusStation: hasRawTravelField('closestBusStation') ? `${rawTravel.closestBusStation || ''}` : '',
    closestTubeStation: hasRawTravelField('closestTubeStation') ? `${rawTravel.closestTubeStation || ''}` : '',
  };
  config.services.transport = {
    ...transport,
    enabled: Boolean(config.services.travel.enabled),
    provider: config.services.travel.transportProvider || transport.provider || 'none',
    homeAirport: config.services.travel.homeAirport || '',
    homeStation: config.services.travel.closestTrainStation || '',
    refreshMinutes: Number(config.services.travel.refreshMinutes) || Number(transport.refreshMinutes) || 30,
  };
  config.services.routing = {
    ...routing,
    enabled: Boolean(config.services.travel.enabled),
    provider: config.services.travel.routingProvider || routing.provider || 'none',
    baseUrl: config.services.travel.routingBaseUrl || '',
    profile: config.services.travel.routingProfile || routing.profile || 'driving-car',
    googleRoutesEnabled: config.services.travel.googleRoutesEnabled === true,
    googleRoutesForAllModes: config.services.travel.googleRoutesForAllModes === true,
    refreshMinutes: Number(config.services.travel.refreshMinutes) || Number(routing.refreshMinutes) || 30,
  };
  config.services.context = {
    ...config.services.context,
    refreshMinutes: resolveContextRefreshMinutes(rawConfig?.services?.context || config.services.context),
    eventHintRules: normalizeEventHintRules(rawConfig?.services?.context?.eventHintRules ?? config.services.context.eventHintRules),
    rules: normalizeContextRules(rawConfig?.services?.context?.rules ?? config.services.context.rules),
  };
  delete config.services.context.refreshHours;
  config.services.llm = {
    ...config.services.llm,
    baseUrl: typeof config.services.llm?.baseUrl === 'string' ? config.services.llm.baseUrl.trim() : '',
    pipeline: config.services.llm?.pipeline === 'legacy' ? 'legacy' : 'dossier',
    timeoutSeconds: Math.round(clampLlmTimeoutMs((Number(config.services.llm?.timeoutSeconds) || 45) * 1000) / 1000),
  };
  delete config.services.llm.refreshHours;
  config.services.travel.routingBaseUrl = typeof config.services.travel.routingBaseUrl === 'string'
    ? config.services.travel.routingBaseUrl.trim()
    : '';
  config.services.routing.baseUrl = typeof config.services.routing.baseUrl === 'string'
    ? config.services.routing.baseUrl.trim()
    : '';
  config.festive = normalizeFestive(rawConfig?.festive);

  return config;
};

const getAllModules = (config) => {
  const gridModules = collectGridLayoutModules(config?.gridLayouts, config?.gridLayout);
  if (Array.isArray(gridModules)) {
    return gridModules.flatMap((module) => {
      if (!module || typeof module !== 'object') {
        return [];
      }

      const normalizedModule = normalizeLayoutModule(module, config?.moduleSettings);
      const nestedModules = normalizedModule.type === 'module_rotator'
        ? (normalizedModule.config?.modules || []).map((nestedModule) => normalizeLayoutModule(nestedModule, config?.moduleSettings))
        : [];

      return [normalizedModule, ...nestedModules];
    });
  }

  return [];
};

const normalizeEventHintRuleCategory = (value = '') => {
  const normalized = `${value}`.trim().toLowerCase();
  return EVENT_HINT_RULE_CATEGORIES.has(normalized) ? normalized : 'generic';
};

const normalizeEventHintRuleOriginType = (value = '') => {
  const normalized = `${value}`.trim().toLowerCase();
  return EVENT_HINT_RULE_ORIGIN_TYPES.has(normalized) ? normalized : 'home';
};

const normalizeEventHintRuleRouteMode = (value = '') => {
  switch (`${value}`.trim().toLowerCase()) {
    case 'bike':
    case 'cycling':
      return 'bike';
    case 'walk':
    case 'walking':
      return 'walk';
    case 'public_transport':
    case 'transit':
    case 'train':
      return 'public_transport';
    default:
      return 'car';
  }
};

const normalizeEventHintKeywords = (value) => {
  const rawEntries = Array.isArray(value)
    ? value
    : `${value || ''}`.split(/[\n,]/g);

  return Array.from(new Set(rawEntries
    .map((entry) => entry?.toString().trim())
    .filter(Boolean)));
};

const normalizeEventHintWeatherRule = (value) => {
  const normalized = `${value || ''}`.trim().toLowerCase();
  return EVENT_HINT_WEATHER_RULES.has(normalized) ? normalized : 'none';
};

const normalizeEventHintAlternativeTransportOptions = (value) => (Array.isArray(value) ? value : [])
  .map((option, index) => {
    const label = typeof option?.label === 'string' ? option.label.trim() : '';
    const reminderText = typeof option?.reminderText === 'string' ? option.reminderText.trim() : '';
    const showPolicy = EVENT_HINT_ALT_TRANSPORT_POLICIES.has(`${option?.showPolicy || ''}`.trim().toLowerCase())
      ? `${option.showPolicy}`.trim().toLowerCase()
      : 'always';

    if (!label && !reminderText) {
      return null;
    }

    return {
      id: typeof option?.id === 'string' && option.id.trim() ? option.id.trim() : `event_hint_alt_${index + 1}`,
      label,
      reminderText,
      showPolicy,
    };
  })
  .filter(Boolean);

// Answers and rules of the brief have a `match`. The others are from the editor of earlier versions.
const normalizeEventHintRules = (rawRules = []) => (Array.isArray(rawRules) ? rawRules : [])
  .map((rule, index) => {
    if (rule && typeof rule === 'object' && rule.match) {
      return normalizeEntryRule(rule, `event_hint_${index + 1}`);
    }
    const arriveEarlyMinutes = Number(rule?.arriveEarlyMinutes);
    const prepNotes = typeof rule?.prepNotes === 'string' && rule.prepNotes.trim()
      ? rule.prepNotes.trim()
      : (typeof rule?.additionalInfo === 'string' ? rule.additionalInfo.trim() : '');
    const freeformContext = typeof rule?.freeformContext === 'string' && rule.freeformContext.trim()
      ? rule.freeformContext.trim()
      : '';
    return {
      id: typeof rule?.id === 'string' && rule.id.trim() ? rule.id.trim() : `event_hint_${index + 1}`,
      enabled: rule?.enabled !== false,
      label: typeof rule?.label === 'string' ? rule.label.trim() : '',
      keywords: normalizeEventHintKeywords(rule?.keywords),
      category: normalizeEventHintRuleCategory(rule?.category),
      personLabel: typeof rule?.personLabel === 'string' ? rule.personLabel.trim() : '',
      locationLabel: typeof rule?.locationLabel === 'string' ? rule.locationLabel.trim() : '',
      locationAddress: typeof rule?.locationAddress === 'string' ? rule.locationAddress.trim() : '',
      prepNotes,
      freeformContext,
      additionalInfo: typeof rule?.additionalInfo === 'string' ? rule.additionalInfo.trim() : '',
      weatherRule: normalizeEventHintWeatherRule(rule?.weatherRule),
      alternativeTransportOptions: normalizeEventHintAlternativeTransportOptions(rule?.alternativeTransportOptions),
      arriveEarlyMinutes: Number.isFinite(arriveEarlyMinutes) && arriveEarlyMinutes > 0
        ? Math.min(480, Math.round(arriveEarlyMinutes))
        : 0,
      originType: normalizeEventHintRuleOriginType(rule?.originType),
      originReferenceId: typeof rule?.originReferenceId === 'string' ? rule.originReferenceId.trim() : '',
      originLabel: typeof rule?.originLabel === 'string' ? rule.originLabel.trim() : '',
      originAddress: typeof rule?.originAddress === 'string' ? rule.originAddress.trim() : '',
      transportMode: normalizeEventHintRuleRouteMode(rule?.transportMode),
    };
  })
  .filter(Boolean);

module.exports = {
  assertOptionalHttpUrl,
  clone,
  getAllModules,
  normalizeConfig,
  normalizeEventHintRules,
  normalizeHomeAssistantModuleConfig,
  resolveLlmTimeoutMs,
  sanitizeHomeAssistantUrl,
  validateConfigForSave,
  withStoredTileChoices,
};
