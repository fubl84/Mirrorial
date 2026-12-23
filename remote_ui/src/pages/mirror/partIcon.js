import { Blocks, CalendarDays, Clock, CloudSun, Lightbulb, RefreshCw, Route, Sunrise } from 'lucide-react';
import { MODULES } from '../../modules/index.js';

const ICONS = { clock: Clock, weather: CloudSun, calendar: CalendarDays, travel_time: Route, home_assistant: Lightbulb, daily_brief: Sunrise, module_rotator: RefreshCw };
export const iconOf = (type) => MODULES[type]?.icon ?? ICONS[type] ?? Blocks;
