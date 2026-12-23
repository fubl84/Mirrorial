import { refusal } from '../helpers/mirror.js';

// An invented Home Assistant and an invented Google for the tests of the parts.

const thing = (id, name, state, attributes = {}) => ({ entity_id: id, state, attributes: { friendly_name: name, ...attributes } });
// As Home Assistant says it. Any other 404 comes from something else at its address.
const notFound = () => Object.assign(new Error('Request failed with status code 404'), { response: { status: 404, data: { message: 'Entity not found.' } } });
const degrees = { unit_of_measurement: '°C', device_class: 'temperature' };
export const THINGS = [
  thing('sensor.sonde_schlafzimmer_temperatur', 'Sonde Schlafzimmer Temperatur', '18.5', degrees),
  thing('sensor.sonde_bad_temperatur', 'Sonde Bad Temperatur', '21.4', degrees),
  thing('light.flur_eg', 'Licht Flur EG', 'on'),
  thing('binary_sensor.fenster_kueche', 'Fenster Küche', 'off', { device_class: 'window' }),
  thing('lock.haustuer', 'Haustür', 'locked'),
  thing('climate.wohnzimmer', 'Heizung Wohnzimmer', 'heat'),
  thing('sensor.keller_feuchte', 'Keller Feuchte', 'unavailable', { unit_of_measurement: '%', device_class: 'humidity' }),
  ...Array.from({ length: 14 }, (_, at) => thing(`switch.steckdose_${at + 1}`, `Steckdose ${at + 1}`, 'off')),
];

// Home Assistant answers by the address, and not only by the name of the computer as the other services of the tests.
//   things  can be changed by the test, null = it does not answer
//   refuses the key is not accepted
//   asked   for its things. Whether it is there at all, the menu wants to know on every page
// -> { things, refuses, asked }
export const addHouse = (mirror) => {
  const house = { things: THINGS, refuses: false, asked: [] };
  const others = mirror.network.answer;
  mirror.network.answer = (url, params, body) => {
    const { hostname, pathname } = new URL(url);
    if (hostname !== 'ha.example') return others(url, params, body);
    const isGreeting = pathname === '/api/';
    if (!isGreeting) house.asked.push(pathname);
    if (house.refuses) return refusal(401);
    if (!house.things) return null;
    if (isGreeting) return { message: 'API running.' };
    const id = decodeURIComponent(pathname.split('/')[3] ?? '');
    if (!id) return house.things;
    const found = house.things.find(({ entity_id: each }) => each === id);
    if (!found) throw notFound();
    return found;
  };
  return house;
};

// Google Routes: every way takes `minutes`. null = no such way, a refusal = as it is.
//   -> { minutes, asked: the questions }
export const addGoogle = (mirror, minutes = 24) => {
  const google = { minutes, asked: [] };
  mirror.services['routes.googleapis.com'] = (params, body) => {
    google.asked.push(JSON.parse(body));
    const { minutes: now } = google;
    if (typeof now !== 'number') return now ?? {};
    return { routes: [{ duration: `${now * 60}s`, staticDuration: `${now * 60}s`, distanceMeters: 9000 }] };
  };
  return google;
};
