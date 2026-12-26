import { useEffect, useRef } from 'react';
import { route } from '../../app/route.js';
import { MODULES } from '../../modules/index.js';
import { useStore } from '../../settings/createStore.js';
import { useSettings } from '../../settings/index.js';
import { CelebrationsPage } from './CelebrationsPage.jsx';
import { Designer } from './Designer.jsx';
import { PartPage } from './PartPage.jsx';
import { TimesPage } from './TimesPage.jsx';
import { useSteps } from './actions.js';

const TYPING = 'input:not([type=checkbox], [type=radio], [type=color]), textarea';

// Ctrl or Cmd with Z, everywhere on these pages. In a text it stays the undo of the browser.
const useUndoKeys = () => {
  const { undo, redo } = useSteps();
  const latest = useRef(null);
  latest.current = { undo, redo };
  useEffect(() => {
    const press = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.target.closest?.(TYPING) || document.querySelector('dialog[open]')) return;
      const key = event.key.toLowerCase();
      const isRedo = (key === 'z' && event.shiftKey) || (key === 'y' && !event.shiftKey);
      if (!isRedo && key !== 'z') return;
      event.preventDefault();
      latest.current[isRedo ? 'redo' : 'undo']();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);
};

// Where a part hangs is changed on the picture, also when its other settings have a page of their own.
const ON_PICTURE = [' moved', ' size', ' align', ' part'];

//   #/mirror                the picture with all parts
//   #/mirror/weather_1      the same with this part chosen
//   #/mirror/ha_1           the page of a part that needs one (`Details` in modules/index.js), also #/mirror/ha_1/<tile>
//   #/mirror/celebrations
//   #/mirror/times          the times of day, also #/mirror/times/<part>
export const MirrorPage = () => {
  const { parts: [first], wanted } = useStore(route);
  const { draft } = useSettings();
  useUndoKeys();
  if (first === 'celebrations') return <CelebrationsPage />;
  if (first === 'times') return <TimesPage />;
  const hasPage = Boolean(MODULES[draft.modules[first]?.type]?.Details);
  const isOnPicture = wanted?.address === `mirror/${first}` && ON_PICTURE.some((label) => wanted.key.endsWith(label));
  return hasPage && !isOnPicture ? <PartPage id={first} /> : <Designer />;
};
