import { useSyncExternalStore } from 'react';
import { forDisplay } from '../../../backend/src/settings/forDisplay.mjs';
import { mirror } from '../app/mirror.js';
import { hrefOf } from '../app/route.js';
import LiveMirror from '../mirror/LiveMirror.jsx';
import { findPart, uprightSize } from '../mirror/bridge.js';
import { useStore } from '../settings/createStore.js';
import { useSettings } from '../settings/index.js';
import { useTexts } from '../texts/index.js';
import { Card, Stack } from '../ui/Card.jsx';

// On a phone the picture would be a second app in its memory, below everything else.
const WIDE = window.matchMedia('(min-width: 768px)');
const watchWidth = (listener) => {
  WIDE.addEventListener('change', listener);
  return () => WIDE.removeEventListener('change', listener);
};
const useIsWide = () => useSyncExternalStore(watchWidth, () => WIDE.matches);

const OnMirror = ({ id }) => {
  const { modules: texts } = useTexts();
  const { draft } = useSettings();
  const { answer } = useStore(mirror);
  const size = answer?.mirror;
  const isThere = Boolean(findPart(forDisplay(draft), uprightSize(size, draft.system.rotation), id));
  return (
    <Card title={texts.onMirror}>
      {isThere ? <div className="overflow-hidden rounded-control border border-line"><LiveMirror settings={draft} size={size} only={id} /></div> : <p className="text-small text-soft">{texts.notThere}</p>}
    </Card>
  );
};

// To the service that a part gets its values from.
export const OpenLink = ({ to, children }) => <a href={hrefOf(to)} className="-mx-1 inline-flex min-h-[44px] items-center rounded-lg px-1 font-semibold text-pink">{children}</a>;

// The page of a part: its things, and beside them how it looks on the mirror.
//   id    of the part
//   more  a block below the picture
export const Beside = ({ id, more, children }) => (
  <div className="grid min-w-0 items-start gap-3.5 md:gap-[22px] xl:grid-cols-[minmax(0,1fr)_330px]">
    <Stack>{children}</Stack>
    <div className="grid min-w-0 items-start gap-[22px] md:grid-cols-2 xl:grid-cols-1">{useIsWide() && <OnMirror id={id} />}{more}</div>
  </div>
);
