import LiveMirror from '../../mirror/LiveMirror.jsx';
import { MODULES } from '../../modules/index.js';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { Card, Stack } from '../../ui/Card.jsx';
import { Page } from '../../ui/Page.jsx';
import { pathTo } from '../../settings/paths.js';
import { useDesigner } from './designer.js';
import { sideOf } from './parts.js';

// A part whose settings need room: "#/mirror/ha_1". Beside them stands this part alone, as it is on the mirror.
// `Details` brings its own cards, because only it knows their titles and buttons.
export const PartPage = ({ id }) => {
  const { tree, side: wanted, sizeOf, nameOf, typeOf, texts } = useDesigner();
  const all = useTexts();
  const { Details, summary } = MODULES[typeOf(id)];
  const side = sideOf(tree, id, wanted);
  return (
    <Page address={`mirror/${id}`} title={nameOf(id)} sub={summary?.(tree.modules[id].config, all)} back={{ to: 'mirror', label: texts.title }}>
      <div className="grid min-w-0 items-start gap-3.5 md:gap-[22px] min-[1100px]:grid-cols-[minmax(0,1fr)_330px]">
        <Stack><Details key={id} id={id} path={pathTo('modules', id, 'config')} /></Stack>
        <Card title={texts.onMirror} className="min-[1100px]:sticky min-[1100px]:top-6">
          {side
            ? <div className="overflow-hidden rounded-xl"><LiveMirror settings={{ ...tree, system: { ...tree.system, rotation: 0 } }} size={sizeOf(side)} only={id} /></div>
            : <p className="mb-3 text-small text-soft">{texts.add.nowhere}</p>}
          <Button to="mirror" className="mt-3">{texts.toMirror}</Button>
        </Card>
      </div>
    </Page>
  );
};
