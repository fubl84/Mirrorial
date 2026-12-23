export default {
  title: 'Connections',
  sub: 'The services your mirror gets its information from.',
  settings: {
    use: 'Use it',
    allWays: 'Also use it for bike and foot',
    clientId: 'Client ID',
    redirectUri: 'Address for the way back',
    provider: 'Service',
    model: 'Model',
    longestWait: 'Wait at most, in seconds',
    key: 'Key',
  },
  short: { use: 'in use or not' },
  choices: {
    provider: { 'open-meteo': 'Open-Meteo', openweathermap: 'OpenWeatherMap', openai: 'OpenAI', anthropic: 'Anthropic', google: 'Google', custom: 'Another address' },
  },
  names: { googleRoutes: 'Google Routes', openRouteService: 'OpenRouteService', transitous: 'Transitous', aviationStack: 'AviationStack', googleCalendar: 'Google Calendar', homeAssistant: 'Home Assistant', weather: 'Weather', ai: 'AI', brightSky: 'Bright Sky', openHolidays: 'OpenHolidays' },
  // What a key is for, by its name on the mirror. `calendar` is for all links of calendars.
  secrets: {
    'google.clientSecret': 'the key for Google Calendar',
    homeAssistant: 'the key for Home Assistant',
    'weather.openweathermap': 'the key for OpenWeatherMap',
    'routes.google': 'the key for Google Routes',
    'routes.openrouteservice': 'the key for OpenRouteService',
    'flights.aviationstack': 'the key for AviationStack',
    'ai.openai': 'the key for OpenAI',
    'ai.anthropic': 'the key for Anthropic',
    'ai.google': 'the key for Google',
    'ai.custom': 'the key for the AI',
    calendar: 'the link of a calendar',
  },
};
