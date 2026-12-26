import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Check, Plus } from 'lucide-react';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { Sheet } from '../../ui/Sheet.jsx';
import { SelectField, TextField } from '../../ui/fields.jsx';
import { findThings, kindsOf } from './things.js';
import { hasValue, isOnOff, valueText } from './tiles.js';
import { useWholeHouse } from './useThings.js';

const AT_ONCE = 12;

const Thing = ({ thing, isChosen, onAdd }) => {
  const { modules: { tiles: { noValue, search: texts } }, format } = useTexts();
  const value = hasValue(thing) ? valueText(thing, format.language) : noValue;
  return (
    <li className="flex items-center gap-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-snug">{thing.name}</span>
        <span className="block text-small text-soft [overflow-wrap:anywhere]">{/* Whether a lamp is on helps nobody to find it. */}{[...(isOnOff(thing.id) ? [] : [value]), thing.id].join(', ')}</span>
      </span>
      {/* It keeps the focus, so that somebody with a keyboard goes on from here. */}
      <Button icon={isChosen ? Check : Plus} isWaiting={isChosen} aria-label={(isChosen ? texts.isAdded : texts.addIt)(thing.name)} onClick={onAdd}>{isChosen ? texts.added : texts.add}</Button>
    </li>
  );
};

// Somebody can type before the house has answered.
//   things  null = not yet
const Search = ({ things, chosenIds, said, onAdd }) => {
  const { search: texts, isAsking } = useTexts().modules.tiles;
  const [text, setText] = useState('');
  const [kind, setKind] = useState('');
  const [limit, setLimit] = useState(AT_ONCE);
  const list = useRef(null);
  const found = findThings(things ?? [], text, kind);
  const change = (set) => (value) => {
    set(value);
    setLimit(AT_ONCE);
  };
  // The button goes away with the last ones, so the first new one gets the focus.
  const showMore = () => {
    flushSync(() => setLimit(limit + 4 * AT_ONCE));
    list.current.children[limit].querySelector('button').focus();
  };
  return (
    <>
      <TextField type="search" label={texts.label} placeholder={texts.example} value={text} onChange={change(setText)} />
      {things && <SelectField label={texts.kind} value={kind} onChange={change(setKind)} options={[['', `${texts.all} (${things.length})`], ...kindsOf(things, texts.kinds).map(({ id, label, count }) => [id, `${label} (${count})`])]} />}
      <p role="status" className="text-small text-soft">{things ? (found.length && texts.found(found.length)) || texts.nothing : isAsking}</p>
      <ul ref={list} className="divide-y divide-line">
        {found.slice(0, limit).map((thing) => (
          <Thing
            key={thing.id}
            thing={thing}
            isChosen={chosenIds.includes(thing.id)}
            onAdd={() => {
              onAdd(thing);
              announce(said(thing.name));
            }}
          />
        ))}
      </ul>
      {found.length > limit && <Button className="justify-self-start" onClick={showMore}>{texts.more}</Button>}
    </>
  );
};

// Everything that Home Assistant knows, to find something and put it on the mirror.
//   offers     (thing) -> whether it can be chosen here
//   chosenIds  the ids of those that are there already
//   onAdd      (thing) -> void
//   said       (name) -> what is read out then
export const ThingPicker = ({ title, offers = () => true, onClose, ...props }) => {
  const { shell, modules: { tiles: texts } } = useTexts();
  const { things, problem, reload } = useWholeHouse();
  return (
    <Sheet title={title} onClose={onClose} footer={<Button kind="main" onClick={onClose}>{texts.search.done}</Button>}>
      {(things || !problem) && <Search things={things && things.filter(offers)} {...props} />}
      {problem && <Notice tone="amber" action={<Button onClick={reload}>{shell.tryAgain}</Button>}>{problem}</Notice>}
    </Sheet>
  );
};
