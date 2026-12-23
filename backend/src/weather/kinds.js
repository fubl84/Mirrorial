// The one table for what the numbers of the weather services mean. The display has a picture and a word for each kind.

// From, to, kind.
const WMO = [ // Open-Meteo
  [0, 0, 'clear'], [1, 2, 'partly_cloudy'], [3, 3, 'cloudy'], [45, 48, 'fog'], [51, 67, 'rain'], [71, 77, 'snow'],
  [80, 82, 'rain_showers'], [85, 86, 'snow_showers'], [95, 99, 'storm'],
];
const OPEN_WEATHER = [
  [200, 299, 'storm'], [300, 519, 'rain'], [520, 599, 'rain_showers'], [600, 619, 'snow'], [620, 699, 'snow_showers'],
  [700, 799, 'fog'], [800, 800, 'clear'], [801, 802, 'partly_cloudy'], [803, 804, 'cloudy'],
];

// For a number that is new here or missing, clouds promise the least.
const readKind = (table) => (code) => (Number.isFinite(code) && table.find(([from, to]) => code >= from && code <= to)?.[2]) || 'cloudy';

module.exports = { kindOfWmo: readKind(WMO), kindOfOpenWeather: readKind(OPEN_WEATHER) };
