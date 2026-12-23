import { forDisplay } from '../../../../backend/src/settings/forDisplay.mjs';
import { partsOnWall } from '../../mirror/bridge.js';

// What the ways on the mirror cost at Google. Its price list, read on 23 December 2026: a way by car with traffic is one of the
// "Pro" questions, every other way one of the "Essentials". The words for it are in texts/connections.

const PRICES = { car: { free: 5000, dollarsPer1000: 10 }, others: { free: 10_000, dollarsPer1000: 5 } };
const MINUTES_OF_A_MONTH = 31 * 24 * 60;
const SHORTEST = 5; // backend/src/travel/items.js asks no sooner

const waysIn = (parts) => parts.filter(({ type }) => type === 'travel_time').flatMap(({ config }) => config.items).filter(({ enabled }) => enabled);

//   reported  the size of the display, as GET /api/state gives it. Only what hangs on the wall is asked for
// -> { ways, questions, dollars } of a month. `ways` are the ones that Google is asked for
export const costOf = (tree, reported) => {
  const { googleRoutesForAllModes, refreshMinutes } = tree.services.travel;
  const isAsked = ({ mode }) => googleRoutesForAllModes || !['bike', 'walk'].includes(mode);
  const modes = waysIn(partsOnWall(forDisplay(tree), reported)).filter(isAsked).map(({ mode }) => (mode === 'car' ? 'car' : 'others'));
  const kinds = Object.entries(PRICES).map(([kind, { free, dollarsPer1000 }]) => {
    const questions = modes.filter((mode) => mode === kind).length * (MINUTES_OF_A_MONTH / Math.max(SHORTEST, refreshMinutes));
    return { questions, dollars: (Math.max(0, questions - free) / 1000) * dollarsPer1000 };
  });
  const sum = (name) => kinds.reduce((total, kind) => total + kind[name], 0);
  return { ways: modes.length, questions: Math.round(sum('questions') / 10) * 10, dollars: Math.ceil(sum('dollars')) };
};
