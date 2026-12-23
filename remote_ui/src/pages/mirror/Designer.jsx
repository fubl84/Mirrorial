import { useEffect, useRef } from 'react';
import { TriangleAlert } from 'lucide-react';
import { forgetWanted, hrefOf, route } from '../../app/route.js';
import { MODULES } from '../../modules/index.js';
import { useStore } from '../../settings/createStore.js';
import { settings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { Page } from '../../ui/Page.jsx';
import { PartList } from './PartList.jsx';
import { PartPanel } from './PartPanel.jsx';
import { Stage } from './Stage.jsx';
import { Toolbar } from './Toolbar.jsx';
import { HEADING, actionsFor, designer, focusSoon, open, useDesigner } from './actions.js';
import { overlaps } from './layout.js';
import { AddPanel, GapPanel, LookPanel, ReadyMadePanel } from './panels.jsx';
import { partFor, sideOf } from './parts.js';

const PANELS = { part: PartPanel, look: LookPanel, add: AddPanel, readyMade: ReadyMadePanel, gap: GapPanel };

// A part can hang on both sides. A link from the list of changes leads to the one that was changed.
const sideOfChange = (wanted) => settings.get().changes.find(({ key }) => key === wanted?.key)?.path.match(/^\/layouts\/([^/]+)/)?.[1] ?? null;

// A link leads to a part or to one of its fields: "#/mirror/weather_1".
const useAim = ({ tree, saved, side, open: { what, id: chosen } }) => {
  const { parts, address, wanted } = useStore(route);
  const last = useRef(null);
  useEffect(() => {
    if (wanted && wanted.address !== address) return; // the address follows in a moment
    const isNew = last.current !== address;
    last.current = address;
    if (!isNew && !wanted) return;
    const [id] = parts;
    if (!id) {
      aimAtPage(wanted);
      return;
    }
    if (what === 'part' && id === chosen && !wanted) return;
    const changedAt = sideOfChange(wanted);
    const at = changedAt ? partFor(tree, changedAt, id) && changedAt : sideOf(tree, id, side);
    if (at) {
      designer.set((now) => ({ side: at === side ? now.side : at, note: '', open: now.open.id === id ? now.open : { what: 'part', id, tool: null } }));
      // The place of a part is here, its other settings can have a page of their own at the same address.
      if (MODULES[tree.modules[id].type]?.Details) {
        route.set({ parts: [], address: 'mirror', wanted: wanted && { ...wanted, address: 'mirror' } });
        window.location.replace(hrefOf('mirror'));
      }
      // A field takes the focus itself. When none does it, the heading of the part is the right place.
      requestAnimationFrame(() => {
        if (!document.querySelector('[data-panel]')?.contains(document.activeElement)) focusSoon(HEADING);
        if (route.get().wanted) forgetWanted();
      });
    } else if (saved.modules[id]) {
      designer.set({ side: changedAt ?? sideOf(saved, id, side) ?? side });
      if (tree.modules[id] && !sideOf(saved, id, side)) open('add');
      else focusSoon(`[data-removed="${id}"] button`, '[data-parts] h2');
      forgetWanted();
    }
  }, [address, wanted, parts, tree, saved, side, what, chosen]);
};
// The look and the space have no part. Their fields take the focus when they are in view.
const aimAtPage = (wanted) => {
  if (!wanted) return;
  if (wanted.key === 'mirror gap') designer.set({ open: { what: 'gap' }, side: sideOfChange(wanted) });
  else if (wanted.key === 'mirror order') forgetWanted();
  else if (wanted.key.startsWith('mirror ')) designer.set({ open: { what: 'look' } });
};

export const Designer = () => {
  const now = useDesigner();
  const actions = actionsFor(now);
  const { texts, places, side, hangs, nameOf } = now;
  const { format } = useTexts();
  useAim(now);
  useEffect(() => () => designer.set({ note: '' }), []);
  const covered = [...new Set(overlaps(places).flat())];
  const Panel = PANELS[now.open.what];
  const isUpright = side === 'portrait';
  return (
    <Page address="mirror" title={texts.title} sub={texts.sub}>
      <div className="grid min-w-0 gap-3 md:gap-4">
        <Toolbar now={now} />
        {side !== hangs && <p className="text-small text-soft">{texts.otherSide[side]}</p>}
        {covered.length > 0 && <Notice tone="amber" icon={TriangleAlert} title={texts.overlap.title} action={<Button onClick={actions.tidy}>{texts.overlap.tidy}</Button>}>{texts.overlap.text(format.list(covered.map(nameOf)))}</Notice>}
        {places.length === 0 && <Notice title={texts.empty.title} action={<Button onClick={actions.begin}>{texts.empty.begin}</Button>}>{texts.empty.text}</Notice>}
        <div className="grid min-w-0 items-start gap-3.5 md:gap-[22px] min-[1100px]:grid-cols-[190px_minmax(0,1fr)_330px] xl:grid-cols-[212px_minmax(0,1fr)_352px] xl:gap-7">
          {/* On a phone the picture stands beside the list, and the settings below both. */}
          <div className={`grid min-w-0 items-start gap-3.5 md:gap-[22px] min-[1100px]:contents ${isUpright ? 'grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] md:grid-cols-[minmax(0,1fr)_220px]' : ''}`}>
            <div className="min-w-0 min-[1100px]:order-2 min-[1100px]:sticky min-[1100px]:top-6"><Stage {...{ now, actions }} /></div>
            <div className="min-w-0 min-[1100px]:order-1"><PartList {...{ now, actions }} /></div>
          </div>
          <div className="min-w-0 min-[1100px]:order-3"><Panel {...{ now, actions }} /></div>
        </div>
      </div>
    </Page>
  );
};
