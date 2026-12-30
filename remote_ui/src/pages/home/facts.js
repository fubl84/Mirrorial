// What each part of the mirror shows, in a few words: "Bremen", "4 tiles", "Office, School".

import { MODULES } from '../../modules/index.js';
import { nameOfWay, placesIn } from '../../modules/ways/ways.js';

//   about  { tree, card: of GET /api/display/context, cardAt, calendars: how many are on the mirror, notes }, null for what is not there
const FACTS = {
  clock: ({ showSeconds }, { tree }, { home: { parts } }) => parts.clock(tree.system.timeFormat === '12h' ? 12 : 24, showSeconds),
  travel_time: ({ items }, { tree }, texts) => {
    const places = placesIn(tree, texts);
    return items.filter(({ enabled }) => enabled).map((way) => nameOfWay(way, places, texts)).join(', ') || texts.modules.ways.none;
  },
  daily_brief: (config, { card, cardAt }, texts) => (card ? texts.home.parts.brief(card.lines.length, texts.format.clock(cardAt)) : MODULES.daily_brief.summary(config, texts)),
  calendar: (config, { calendars }, texts) => [MODULES.calendar.summary(config, texts), calendars !== null && texts.home.parts.calendars(calendars)].filter(Boolean).join(', '),
  notes: (config, { notes }, texts) => (notes ? texts.home.parts.notes(notes.length) : null),
  module_rotator: ({ pages }, { tree }, texts) => pages.map(({ id }) => texts.modules.types[tree.modules[id]?.type]).filter(Boolean).join(', ') || texts.modules.turns.none,
};

export const factOf = ({ type, config }, about, texts) => (FACTS[type]?.(config, about, texts) ?? MODULES[type]?.summary(config, texts) ?? '');
