import { useState } from 'react';
import { settings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { MoveButtons } from '../../ui/SortableList.jsx';
import { ChoiceField, ColorField, TextField } from '../../ui/fields.jsx';
import { TileIcon, TilePreview } from './TilePreview.jsx';
import { TILE_ICONS } from './tileIcons.js';
import { MAX_NAME, bothStates, domainOf, isOnOff, tidyName } from './tiles.js';

const BothStates = ({ tile, origin }) => {
  const { when } = useTexts().modules.tiles;
  return (
    <div className="flex flex-wrap gap-3">
      {bothStates(tile.entityId).map((state) => (
        <figure key={state} className="flex items-center gap-3 rounded-card bg-black p-3">
          <TilePreview tile={{ ...tile, displayType: 'small' }} thing={{ id: tile.entityId, domain: domainOf(tile.entityId), state }} origin={origin} />
          <figcaption className="pr-1 text-small text-soft">{when[state]}</figcaption>
        </figure>
      ))}
    </div>
  );
};

// What is typed stays as it is, and what is stored has no blanks that nobody sees. The mirror would refuse them.
const NameField = ({ path, name, ...props }) => {
  const [typed, setTyped] = useState(null);
  const change = (text) => {
    setTyped(text);
    settings.set(path, tidyName(text));
  };
  return <TextField {...props} path={path} maxLength={MAX_NAME} value={typed !== null && tidyName(typed) === name ? typed : name} onChange={change} onBlur={() => setTyped(null)} />;
};

// Everything about one tile. Each change is on its preview at once.
//   path    of the tile
//   origin  its name in Home Assistant, when it is known
//   order   for MoveButtons
export const TileSettings = ({ path, tile, origin, order }) => {
  const { emptyName, automatic, icons } = useTexts().modules.tiles;
  const pictures = Object.entries(icons).map(([id, text]) => [id, text, <TileIcon key={id} path={TILE_ICONS[id]} size={20} />]);
  const isWind = tile.icon === 'wind'; // an older mirror has stored it, and it looks the same
  return (
    <>
      <NameField path={`${path}/name`} name={tile.name} help={emptyName} placeholder={origin ?? ''} />
      <ColorField path={`${path}/color`} standard="" />
      {isOnOff(tile.entityId) && <BothStates tile={tile} origin={origin} />}
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <ChoiceField path={`${path}/displayType`} />
        <ChoiceField path={`${path}/icon`} asButtons options={[['auto', automatic], ...pictures.map(([id, ...rest]) => [isWind && id === 'fan' ? 'wind' : id, ...rest])]} />
      </div>
      {order.count > 1 && <MoveButtons {...order} />}
    </>
  );
};
