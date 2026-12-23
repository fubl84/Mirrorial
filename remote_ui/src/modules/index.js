import { BriefForm, CalendarForm, ClockForm, WeatherForm } from './forms.jsx';
import { TilesForm, TilesPage } from './homeassistant/Tiles.jsx';
import { TurnsForm, TurnsPage } from './turns/Turns.jsx';
import { WaysForm, WaysPage } from './ways/Ways.jsx';

// The forms of the parts on the mirror, by the type of the part. A new kind of part is one more entry here, and its icon in
// icons.js.
//   Form     ({ id, path }) -> what stands beside the picture of the mirror. `path` is "/modules/weather_1/config", so a field is
//            <TextField path={`${path}/displayName`} />
//   Details  the same, for a part with more to set than fits there. It is the page at "#/mirror/<id>", and `sub` in the texts is
//            the sentence under its title. Its Form only says what is in it, so every setting stands at one place
//   summary  (config, texts) -> one line for a list of parts, for example "Bremen"
export const MODULES = {
  clock: { Form: ClockForm, summary: ({ showSeconds }, { modules: { clock } }) => (showSeconds ? clock.seconds : clock.noSeconds) },
  weather: { Form: WeatherForm, summary: ({ displayName, location }, { modules: { weather } }) => displayName.trim() || location.split(',')[0].trim() || weather.none },
  calendar: {
    Form: CalendarForm,
    summary: ({ viewMode, maxItems, daysToShow }, { modules: { calendar } }) => (viewMode === 'list' ? calendar.list(maxItems) : calendar.cards(daysToShow)),
  },
  daily_brief: { Form: BriefForm, summary: (config, { modules: { brief } }) => brief.summary },
  home_assistant: { Form: TilesForm, Details: TilesPage, summary: ({ entityCards }, { modules: { tiles } }) => tiles.count(entityCards.length) },
  travel_time: { Form: WaysForm, Details: WaysPage, summary: ({ items }, { modules: { ways } }) => ways.count(items.length) },
  module_rotator: { Form: TurnsForm, Details: TurnsPage, summary: ({ pages }, { modules: { turns } }) => turns.count(pages.length) },
};
