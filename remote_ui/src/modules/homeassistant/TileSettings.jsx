import { settings } from '../../settings/index.js';
import { getAt, setAt } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { FieldPair } from '../../ui/Card.jsx';
import { MoveButtons } from '../../ui/SortableList.jsx';
import { ChoiceField, ColorField, TextField } from '../../ui/fields.jsx';
import { TileIcon, TilePreview } from './TilePreview.jsx';
import { TILE_ICONS } from './tileIcons.js';
import { MAX_NAME, bothStates, domainOf, isOnOff, tidyName } from './tiles.js';

const BothStates = ({ tile, thing }) => {
  const { when } = useTexts().modules.tiles;
  return (
    <div className="flex flex-wrap gap-3">
      {bothStates(tile.entityId).map((state) => (
        <figure key={state} className="flex items-center gap-3 rounded-card bg-black p-3">
          <TilePreview tile={{ ...tile, displayType: 'small' }} thing={{ id: tile.entityId, domain: domainOf(tile.entityId), name: thing?.name ?? tile.entityId, state }} />
          <figcaption className="pr-1 text-small text-soft">{when[state]}</figcaption>
        </figure>
      ))}
    </div>
  );
};

// Everything about one tile. Each change is on its preview at once.
//   path   of the tile
//   thing  what Home Assistant says about it, or nothing
//   order  for MoveButtons
export const TileSettings = ({ path, tile, thing, order }) => {
  const { emptyName, automatic, icons } = useTexts().modules.tiles;
  const pictures = Object.entries(icons).map(([id, text]) => [id, text, <TileIcon key={id} path={TILE_ICONS[id]} size={20} />]);
  const isWind = tile.icon === 'wind'; // an older mirror has stored it, and it looks the same
  const name = `${path}/name`;
  return (
    <>
      <TextField path={name} help={emptyName} placeholder={thing?.name ?? ''} maxLength={MAX_NAME} onBlur={() => settings.change((tree) => setAt(tree, name, tidyName(getAt(tree, name))))} />
      <ColorField path={`${path}/color`} standard="" />
      {isOnOff(tile.entityId) && <BothStates tile={tile} thing={thing} />}
      <FieldPair>
        <ChoiceField path={`${path}/displayType`} />
        <ChoiceField path={`${path}/icon`} asButtons options={[['auto', automatic], ...pictures.map(([id, ...rest]) => [isWind && id === 'fan' ? 'wind' : id, ...rest])]} />
      </FieldPair>
      {order.count > 1 && <MoveButtons {...order} />}
    </>
  );
};
