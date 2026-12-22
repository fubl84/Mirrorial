// Weather by the hour from Open-Meteo. The place is rounded to about a kilometre: more precision helps nobody here.

const ENDPOINT = 'https://api.open-meteo.com/v1/forecast';

const fetch = async ({ params: { from } }, { http, signal }) => {
  const { hourly } = await http.getJson(ENDPOINT, {
    signal,
    params: {
      latitude: from.lat.toFixed(2),
      longitude: from.lon.toFixed(2),
      timezone: 'auto',
      timeformat: 'unixtime',
      forecast_days: 3,
      hourly: 'precipitation,precipitation_probability,snowfall,temperature_2m',
    },
  });
  // Rain and snow are given for the hour BEFORE the time they stand at, the temperature for that very moment. So what
  // falls between 14:00 and 15:00 stands at 15:00, and the last hour has no value of its own.
  const hours = hourly.time.slice(0, -1).map((time, index) => ({
    t: time * 1000,
    mm: hourly.precipitation[index + 1],
    prob: hourly.precipitation_probability[index + 1],
    snow: hourly.snowfall[index + 1],
    temp: hourly.temperature_2m[index],
  }));
  return { status: 'live', value: { hours } };
};

module.exports = {
  id: 'openMeteo',
  kinds: ['hours'],
  secret: null,
  dailyCap: 200,
  attribution: { text: 'Weather data by Open-Meteo.com', url: 'https://open-meteo.com/' },
  covers: ({ kind, params }) => kind === 'hours' && Boolean(params.from),
  example: (now) => ({ key: 'example', kind: 'hours', eventAt: now, params: { from: { lat: 52.52, lon: 13.37 } } }),
  fetch,
};
