// Mirrors of version 1 as they could stand on a wall, made up by a dice that always falls the same way for the same number. Every text
// is used once, so it can be found again.
//
//   createOldHome(number) -> { config, household, sources, secrets, calendarCache }, as in test/fixtures/contract/before.json

const createDice = (seed) => {
  let state = (seed * 2654435761) >>> 0;
  const roll = () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const upTo = (count) => Math.floor(roll() * count);
  return { is: (chance = 0.5) => roll() < chance, upTo, between: (from, to) => from + upTo(to - from + 1), oneOf: (list) => list[upTo(list.length)] };
};

const GRIDS = { portrait: [[4, 8], [6, 12], [24, 48], [5, 10]], landscape: [[6, 4], [12, 8], [30, 20], [8, 4]] };
const TYPES = ['clock', 'weather', 'calendar', 'daily_brief', 'home_assistant', 'travel_time'];

const createOldHome = (seed) => {
  const { is, between, oneOf } = createDice(seed);
  let words = 0;
  const word = (kind) => { words += 1; return `${kind} ${seed}-${words}`; };
  const color = () => `#${between(0x100000, 0xffffff).toString(16)}`;
  const some = (most, make, least = 0) => Array.from({ length: between(least, most) }, (_, index) => make(index));

  const sources = some(4, (index) => {
    const type = is(0.3) ? 'caldav' : 'ics';
    const host = `calendar-${seed}-${index}.example.org`;
    return {
      id: `calendar_source_${index + 1}`, type, name: is(0.8) ? word('Kalender') : '', enabled: is(0.8), color: is() ? color() : '',
      url: type === 'caldav' ? `https://${host}/dav/geheim-${index}/` : `${oneOf(['https', 'webcal', 'http'])}://${host}:8443/geheim-${index}.ics`,
      username: type === 'caldav' ? word('user') : '', ownerEmails: is(0.3) ? [`person${index}@example.org`] : [],
    };
  });
  const numbers = [
    'familie@group.calendar.google.com', 'lena@example.com',
    ...sources.flatMap(({ id, type, url }) => (type === 'caldav' ? ['eins', 'zwei'].map((name) => `${id}:/dav/${name}/`) : [`${id}:${url}`])),
  ];
  const someNumbers = () => numbers.filter(() => is(0.4));

  const settingsOf = {
    clock: () => ({ showSeconds: is(), format: '24h' }),
    weather: () => ({
      provider: 'open-meteo', lat: between(-80, 80) + 0.25, lon: between(-170, 170) + 0.5, refreshMinutes: 30, location: 'Berlin', displayName: word('Bei'), city: word('Stadt'), postalCode: is() ? word('PLZ') : '', country: 'Deutschland',
    }),
    calendar: () => ({ viewMode: oneOf(['list', 'day_cards']), maxItems: between(1, 10), daysToShow: between(1, 7), calendarColors }),
    daily_brief: () => dailyBrief,
    home_assistant: () => ({
      enabled: is(0.8), ...login, entityCards: some(4, () => ({ entityId: word('sensor').replace(' ', '.'), icon: oneOf(['auto', 'lightbulb']), displayType: oneOf(['small', 'medium', 'large']), name: is() ? word('Kachel') : '', color: is(0.3) ? color() : '' }), 1),
    }),
    travel_time: () => ({
      items: some(3, (index) => ({
        id: `travel_route_${index + 1}`, label: word('Weg'), enabled: is(0.8), originType: 'home', originReferenceId: '', originLabel: '', originAddress: '', destinationType: 'custom', destinationReferenceId: '', destinationLabel: word('Ziel'), destinationAddress: word('Strasse'), mode: oneOf(['car', 'bike', 'walk', 'public_transport']),
      })),
    }),
  };
  const calendarColors = Object.fromEntries(someNumbers().map((number) => [number, color()]));
  const dailyBrief = { maxItems: between(1, 3), pageSeconds: 10 };
  const login = { url: `http://ha-${seed}.example.org:8123`, token: word('geheim-ha') };
  const shared = Object.fromEntries(TYPES.map((type) => [type, settingsOf[type]()]));

  // Most parts have the settings of their type, as after a save. Some have their own, as in a file that was made by hand.
  const configFor = (type) => (is(0.7) ? structuredClone(shared[type]) : settingsOf[type]());
  const layoutOf = (side) => {
    const [columns, rows] = oneOf(GRIDS[side]);
    const across = columns / (columns % 2 ? 1 : 2);
    const slots = Array.from({ length: 4 }, (_, row) => [0, 1].map((column) => ({ x: column * across, y: row * Math.floor(rows / 4) }))).flat().filter(({ x }) => x < columns);
    const modules = slots.filter(() => is(0.6)).map((slot, index) => {
      const type = is(0.2) ? 'module_rotator' : oneOf(TYPES);
      const place = { ...slot, w: across, h: Math.floor(rows / 4), align: oneOf(['stretch', 'start', 'center', 'end']) };
      const pages = () => Array.from({ length: between(1, 3) }, (_, page) => {
        const kind = oneOf(TYPES);
        return { id: `rotator_${kind}_${page + 1}`, type: kind, align: 'stretch', config: configFor(kind) };
      });
      const config = type === 'module_rotator' ? { rotationSeconds: between(3, 120), animation: oneOf(['swipe', 'blend', 'lift', 'none']), modules: pages() } : configFor(type);
      return { id: `${type}_${is(0.8) ? index + 1 : 1}`, type, ...place, config };
    });
    return { template: 'portrait_focus', columns, rows, gap: between(4, 24), modules };
  };
  const portrait = layoutOf('portrait');

  const provider = oneOf(['openai', 'anthropic', 'google', 'custom']);
  const travel = {
    enabled: true, transportProvider: oneOf(['none', 'aviationstack']), routingProvider: oneOf(['none', 'openrouteservice']), routingBaseUrl: is(0.3) ? `https://ors-${seed}.example.org/` : '', googleRoutesEnabled: is(), googleRoutesForAllModes: is(), refreshMinutes: between(5, 60), homeAirport: word('Flughafen'), closestTrainStation: word('Bahnhof'), closestBusStation: word('Bus'), closestTubeStation: '',
  };
  const home = {
    config: {
      system: { fps: 30, rotation: oneOf([0, 90, 180, 270]), units: 'metric', timezone: oneOf(['UTC', 'Europe/Berlin', 'Etc/UTC']), displayLocale: oneOf(['de', 'en']), timeFormat: oneOf(['12h', '24h']), previewResolution: 'auto', backendUrl: 'http://127.0.0.1:3000', power: { autoShutdownEnabled: is(), autoShutdownTime: '22:15' } },
      theme: { primaryColor: color(), secondaryColor: color(), accentColor: color(), fontSizeBase: between(12, 32), fontFamily: oneOf(['Roboto', 'Inter']) },
      services: {
        google: { clientId: word('client'), redirectUri: 'http://localhost:3000/api/auth/google/callback', selectedCalendarIds: numbers.slice(0, 2) },
        context: {
          tripLookaheadDays: between(1, 60), birthdayLookaheadDays: between(1, 30), briefCalendarMode: oneOf(['exclude_selected', 'include_selected', 'all']), briefIncludedCalendarIds: someNumbers(), briefExcludedCalendarIds: someNumbers(), suppressRoutineRecurringEvents: is(),
          calendarSyncMinutes: between(5, 180), signals: { travel: is(), birthdays: is(), household: is(), nextEvent: is(), highlights: is(), commute: is() },
          eventHintRules: sources.map(({ id, url }, index) => ({ id: `rule_${index}`, origin: 'answer', createdAt: '2026-03-04T18:40:00.000Z', enabled: is(), match: { scope: 'entry', id: `${id}:${id}:${id}:${url}:${index + 1}`, title: word('Termin'), start: '2026-03-19' }, bring: word('Tasche') })),
          rules: { alwaysShow: [word('Immer')], neverShow: [word('Nie')], routineHints: [] },
        },
        llm: { enabled: is(), provider, model: word('model'), baseUrl: provider === 'custom' ? `http://ai-${seed}.example.org:11434/v1` : '', privacyMode: oneOf(['off', 'local-only', 'cloud-redacted', 'full']), timeoutSeconds: between(10, 180) },
        travel,
      },
      gridLayouts: { portrait, landscape: layoutOf('landscape') },
      gridLayout: structuredClone(portrait),
      moduleSettings: shared,
    },
    household: {
      home: { label: 'Zuhause', address: word('Lindenweg'), location: { latitude: 53.1, longitude: 8.8 } },
      members: some(4, (index) => ({ id: `member_${index + 1}`, name: word('Kind'), nickname: is() ? word('Spitzname') : '', birthdate: '2016-09-14', emails: [], calendarIds: someNumbers(), tags: is() ? [word('Klasse')] : [], shareInBrief: is(), allowAgeReveal: is(), commute: { mode: oneOf(['auto', 'car', 'bike']) }, places: { work: { label: word('Arbeit'), address: word('Hafen'), location: null } } })),
      savedPlaces: some(3, (index) => ({ id: `place_${index + 1}`, name: word('Ort'), address: word('Gasse'), category: 'sports', indoor: is(), tags: [], location: null })),
      calendarRoles: Object.fromEntries(someNumbers().map((number) => [number, { role: oneOf(['person', 'shared', 'ignore']), info: null, work: is() }])),
      travelMode: oneOf(['', 'car', 'bike']),
    },
    sources: { sources },
    secrets: {
      google: { clientSecret: word('geheim-google') }, llm: { apiKey: word('geheim-ai') }, transport: is() ? { apiKey: word('geheim-flug') } : {}, routing: { ...(is() && { apiKey: word('geheim-ors') }), googleRoutesApiKey: word('geheim-routes') },
      calendarSources: Object.fromEntries(sources.filter(({ type }) => type === 'caldav').map(({ id }) => [id, { password: word('geheim-dav') }])),
    },
    calendarCache: {
      syncedAt: '2026-03-18T05:55:00.000Z',
      calendars: numbers.map((id) => ({ id, summary: word('Name'), ...(id.includes(':') && { sourceId: id.split(':')[0] }) })),
      events: numbers.map((calendarId) => ({ id: word('event'), title: word('Eintrag'), start: '2026-03-19', calendarId, htmlLink: '', ...(calendarId.includes(':') && { sourceId: calendarId.split(':')[0] }) })),
      sources: sources.map(({ id, type, name, url }) => ({ id, type, name: name || url, status: 'ready', eventCount: 1 })),
    },
  };
  home.config.festive = { christmas: { enabled: is(), from: oneOf(['12-01', '12-23']), to: oneOf(['12-27', '01-06']), look: oneOf(['village', 'paper']) }, birthday: { enabled: is() } };
  return home;
};

module.exports = { createOldHome };
