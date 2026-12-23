import { useState } from 'react';
import { useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { PlacePicker } from '../../ui/PlaceField.jsx';
import { SelectField } from '../../ui/fields.jsx';
import { OTHER, endFrom, keyOf, nameOfEnd } from './ways.js';

// Where a way begins or ends: a place that the mirror knows, or another address.
//   side      'from' or 'to'
//   end       { type, id, label, address }, null = nobody has chosen yet
//   path      of the setting, for a way that is there already. Else `label`
//   onChange  (end) -> void
export const PlaceChoice = ({ side, end, places, onChange, ...field }) => {
  const texts = useTexts();
  const { ways } = texts.modules;
  const { draft } = useSettings();
  const [text, setText] = useState('');
  const canSearch = draft.services.llm.privacyMode !== 'local-only';
  const isOpen = canSearch ? texts.shell.place.notChosen : ways.takeAsItIs(texts.shell.place.asItIs);
  const chosen = end ? keyOf(end) : '';
  const known = places.filter(({ key, address }) => address?.trim() || key === chosen).map(({ key, name }) => [key, name]);
  const options = [
    ...(end ? [] : [['', ways.choose]]),
    ...known,
    ...(end && end.type !== OTHER && !known.some(([key]) => key === chosen) ? [[chosen, nameOfEnd(end, places, texts)]] : []),
    [OTHER, ways.other],
  ];
  return (
    <div className="grid content-start gap-3">
      <SelectField {...field} options={options} value={chosen} onChange={(key) => onChange(endFrom(key))} />
      {end?.type === OTHER && (
        <PlacePicker
          label={ways.addressOf[side]}
          help={text ? isOpen : ways.writeAddress}
          value={end.address && nameOfEnd(end, places, texts)}
          canSearch={canSearch}
          onText={setText}
          onPick={({ address, typed }) => onChange({ type: OTHER, address: address ?? typed })}
          onClear={() => onChange({ type: OTHER })}
        />
      )}
    </div>
  );
};
