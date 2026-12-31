import { Blocks, BusFront, CalendarClock, CalendarDays, Clock, CloudSun, DoorOpen, Flower2, Lightbulb, PenLine, RefreshCw, Route, Sunrise } from 'lucide-react';
import { BinIcon } from '../ui/BinIcon.js';
import { BinsForm, BriefForm, CalendarForm, ClockForm, HoursForm, NotesForm, WeatherForm } from './forms.jsx';
import { AirForm } from './air/Air.jsx';
import { DeparturesForm } from './departures/Departures.jsx';
import { TilesForm, TilesPage } from './homeassistant/Tiles.jsx';
import { HouseForm } from './house/House.jsx';
import { TurnsForm, TurnsPage } from './turns/Turns.jsx';
import { WaysForm, WaysPage } from './ways/Ways.jsx';

// The parts of the mirror, by their type. A new kind of part is one more entry here, and its words are in texts/modules.*. What it
// stores and how large it is, the mirror says (backend/src/settings/moduleTypes.js).
//   icon     everywhere the part has a name
//   Form     ({ id, path }) -> what stands beside the picture of the mirror. `path` is "/modules/weather_1/config", so a field is
//            <TextField path={`${path}/displayName`} />
//   Details  the same, for a part with more to set than fits there. It is the page at "#/mirror/<id>", and `sub` in the texts is
//            the sentence under its title. Its Form only says what is in it, so every setting stands at one place
//   summary  (config, texts) -> one line for a list of parts, for example "Bremen"
export const MODULES = {
  clock: { icon: Clock, Form: ClockForm, summary: ({ showSeconds }, { modules: { clock } }) => (showSeconds ? clock.seconds : clock.noSeconds) },
  weather: { icon: CloudSun, Form: WeatherForm, summary: ({ displayName, location }, { modules: { weather } }) => displayName.trim() || location.split(',')[0].trim() || weather.none },
  calendar: {
    icon: CalendarDays,
    Form: CalendarForm,
    summary: ({ viewMode, maxItems, daysToShow }, { modules: { calendar } }) => (viewMode === 'list' ? calendar.list(maxItems) : calendar.cards(daysToShow)),
  },
  daily_brief: { icon: Sunrise, Form: BriefForm, summary: (config, { modules: { brief } }) => brief.summary },
  home_assistant: { icon: Lightbulb, Form: TilesForm, Details: TilesPage, summary: ({ entityCards }, { modules: { tiles } }) => tiles.count(entityCards.length) },
  house_check: { icon: DoorOpen, Form: HouseForm, summary: ({ things }, { modules: { house } }) => house.count(things.length) },
  travel_time: { icon: Route, Form: WaysForm, Details: WaysPage, summary: ({ items }, { modules: { ways } }) => ways.count(items.length) },
  bins: { icon: BinIcon, Form: BinsForm, summary: (config, { modules: { bins } }) => bins.summary },
  hours_ahead: { icon: CalendarClock, Form: HoursForm, summary: (config, { modules: { hours } }) => hours.summary },
  air: { icon: Flower2, Form: AirForm, summary: (config, { modules: { air } }) => air.summary },
  departures: { icon: BusFront, Form: DeparturesForm, summary: ({ stop }, { modules: { departures } }) => stop.name || departures.none },
  notes: { icon: PenLine, Form: NotesForm, summary: (config, { modules: { notes } }) => notes.summary },
  module_rotator: { icon: RefreshCw, Form: TurnsForm, Details: TurnsPage, summary: ({ pages }, { modules: { turns } }) => turns.count(pages.length) },
};

// A newer mirror can have a kind of part that this page does not know.
export const iconOf = (type) => MODULES[type]?.icon ?? Blocks;
