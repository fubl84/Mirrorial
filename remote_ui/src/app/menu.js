import { Home, LayoutDashboard, Plug, Settings2, Sunrise, Users } from 'lucide-react';

// The pages in the order of the menu. Their words are in texts/<id>.en.js and texts/<id>.de.js.
export const MENU = [
  { id: 'home', icon: Home },
  { id: 'mirror', icon: LayoutDashboard },
  { id: 'brief', icon: Sunrise },
  { id: 'people', icon: Users },
  { id: 'connections', icon: Plug },
  { id: 'system', icon: Settings2 },
];
// On a phone these stand behind "More".
export const BEHIND_MORE = ['connections', 'system'];
