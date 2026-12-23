import { Blocks, CalendarDays, Clock, CloudSun, Lightbulb, RefreshCw, Route, Sunrise } from 'lucide-react';

const ICONS = { clock: Clock, weather: CloudSun, calendar: CalendarDays, travel_time: Route, home_assistant: Lightbulb, daily_brief: Sunrise, module_rotator: RefreshCw };

// The icon of a kind of part, everywhere. A newer mirror can have a kind that this page does not know.
export const iconOf = (type) => ICONS[type] ?? Blocks;
