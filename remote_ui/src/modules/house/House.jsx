import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Minus, Pencil, Plus, Trash2 } from 'lucide-react';
import { route } from '../../app/route.js';
import { useStore } from '../../settings/createStore.js';
import { settings, useSettings } from '../../settings/index.js';
import { getAt, pathTo, rowsOf, setAt } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button, IconButton } from '../../ui/Button.jsx';
import { FieldGroup } from '../../ui/Field.jsx';
import { RemovedRow } from '../../ui/List.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { useField } from '../../ui/useField.js';
import { OpenLink } from '../Beside.jsx';
import { ThingPicker } from '../homeassistant/ThingPicker.jsx';
import { NameField } from '../homeassistant/TileSettings.jsx';
import { hasValue, nameOf } from '../homeassistant/tiles.js';
import { useWholeHouse } from '../homeassistant/useThings.js';
import { MOST_THINGS, addThings, canBeChecked, groupsOf, removeThings } from './house.js';

//   is  'all', 'some' or 'none'
const CheckBox = ({ is, onChange, children }) => {
  const input = useRef(null);
  useEffect(() => { input.current.indeterminate = is === 'some'; }, [is]);
  const Icon = { all: Check, some: Minus }[is];
  return (
    <label className="relative flex min-h-[44px] min-w-0 flex-1 cursor-pointer items-center gap-3 py-1.5">
      <input ref={input} type="checkbox" checked={is === 'all'} onChange={onChange} className="absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-lg" />
      <span aria-hidden className={`pointer-events-none grid h-6 w-6 shrink-0 place-items-center rounded-md border ${Icon ? 'border-pink bg-pink text-onpink' : 'border-control'}`}>{Icon && <Icon size={18} strokeWidth={3} />}</span>
      {children}
    </label>
  );
};

const Words = ({ name, sub, isAmber }) => (
  <span className="min-w-0 flex-1 hyphens-auto [overflow-wrap:anywhere]">
    <span className="block leading-snug">{name}</span>
    {sub && <span className={`block text-small ${isAmber ? 'text-amber' : 'text-soft'}`}>{sub}</span>}
  </span>
);

// A thing that is looked at, and behind the pencil the name that the mirror gives it.
//   address   of the thing on this page
//   problem   why the mirror cannot say how it is
//   children  (words) -> what stands in front of the pencil
const Named = ({ address, path, item, origin, problem, children }) => {
  const { modules: { tiles, house: texts } } = useTexts();
  const { address: current } = useStore(route);
  const isAimed = current === address;
  const [isOpen, setIsOpen] = useState(isAimed);
  useEffect(() => { if (isAimed) setIsOpen(true); }, [isAimed]);
  const name = nameOf(item, origin);
  const isRenamed = Boolean(item.name.trim() && origin && item.name !== origin);
  return (
    <>
      <div className="flex items-center gap-1">
        {children(<Words name={name} sub={problem || (isRenamed && tiles.origin(origin))} isAmber={Boolean(problem)} />, name)}
        <IconButton icon={Pencil} label={texts.rename(name)} aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} />
      </div>
      {isOpen && <div className="pb-3 pt-1"><NameField path={`${path}/name`} name={item.name} help={tiles.emptyName} placeholder={origin ?? ''} /></div>}
    </>
  );
};

const Group = ({ address, path, group, items, change }) => {
  const { modules: { tiles, house: texts } } = useTexts();
  const { address: current } = useStore(route);
  const panel = useId();
  const { id, things, chosen } = group;
  const isAimed = things.some((thing) => current === `${address}${pathTo(thing.id)}`);
  const [isOpen, setIsOpen] = useState(isAimed);
  useEffect(() => { if (isAimed) setIsOpen(true); }, [isAimed]);
  const is = (chosen.length === 0 && 'none') || (chosen.length === things.length ? 'all' : 'some');
  const set = (ids, isIn) => change((list, saved) => (isIn ? addThings(list, saved, ids) : removeThings(list, ids)));
  return (
    <li>
      <div className="flex items-center gap-1">
        <CheckBox is={is} onChange={() => set(things.map((thing) => thing.id), is !== 'all')}>
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
            <span className="font-semibold leading-snug">{texts.groups[id]}</span>
            <span className="text-small text-soft">{texts.of(chosen.length, things.length)}</span>
          </span>
        </CheckBox>
        <IconButton icon={ChevronDown} label={texts.oneByOne(texts.groups[id])} aria-expanded={isOpen} aria-controls={isOpen ? panel : undefined} onClick={() => setIsOpen(!isOpen)} className={isOpen ? 'rotate-180' : ''} />
      </div>
      {isOpen && (
        <ul id={panel} aria-label={texts.groups[id]} className="mb-2 ml-3 border-l border-line pl-4">
          {things.map((thing) => {
            const item = items.find(({ entityId }) => entityId === thing.id);
            const box = (words) => <CheckBox is={item ? 'all' : 'none'} onChange={() => set([thing.id], !item)}>{words}</CheckBox>;
            return (
              <li key={thing.id}>
                {item
                  ? <Named address={`${address}${pathTo(thing.id)}`} path={`${path}${pathTo(thing.id)}`} item={item} origin={thing.name} problem={!hasValue(thing) && tiles.noValue}>{box}</Named>
                  : box(<Words name={thing.name} />)}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
};

// What belongs to no group: single devices, and what nobody can sort in, because it is gone or Home Assistant is silent.
//   rows       of rowsOf()
//   problemOf  (thing) -> a text or ''
const Others = ({ address, path, rows, house, names, problemOf, change }) => {
  const { shell } = useTexts();
  const box = useRef(null);
  const wanted = useRef(null);
  // The button that was pressed goes away with its row.
  useEffect(() => {
    if (wanted.current === null) return;
    const row = box.current.querySelector(`[data-thing="${CSS.escape(wanted.current)}"]`) ?? box.current.closest('[data-setting]');
    row.querySelector('button').focus();
    wanted.current = null;
  });
  const press = (id, next, words) => {
    wanted.current = id;
    change(next);
    if (words) announce(words);
  };
  return (
    <ul ref={box} className="divide-y divide-line empty:hidden">
      {rows.map(({ id, value: item, isRemoved }) => {
        const thing = house?.find((each) => each.id === id);
        const origin = thing?.name ?? names[id];
        return (
          <li key={id} data-thing={id}>
            {isRemoved
              ? <RemovedRow name={nameOf(item, origin)} onKeep={() => press(id, (all, saved) => addThings(all, saved, [id]))} />
              : (
                <Named address={`${address}${pathTo(id)}`} path={`${path}${pathTo(id)}`} item={item} origin={origin} problem={problemOf(thing)}>
                  {(words, name) => (
                    <>
                      <span className="flex min-h-[44px] min-w-0 flex-1 items-center py-1.5">{words}</span>
                      <IconButton icon={Trash2} label={`${shell.remove}: ${name}`} onClick={() => press(id, (all) => removeThings(all, [id]), shell.changes.removed(name))} />
                    </>
                  )}
                </Named>
              )}
          </li>
        );
      })}
    </ul>
  );
};

export const HouseForm = ({ id, path: part }) => {
  const { shell, modules: { tiles, house: texts } } = useTexts();
  const { saved, draft, names } = useSettings();
  const { things: house, problem, isAsking, reload } = useWholeHouse();
  const [isAdding, setIsAdding] = useState(false);
  const path = `${part}/things`;
  const items = getAt(draft, path);
  const field = useField({ path, help: texts.later, error: items.length > MOST_THINGS ? texts.tooMany(items.length, MOST_THINGS) : undefined });

  const before = getAt(saved, path) ?? []; // a new part is not saved yet
  const change = (next) => settings.change((tree) => setAt(tree, path, next(getAt(tree, path), before)));
  const groups = groupsOf(house, items.map(({ entityId }) => entityId));
  const isInGroup = (each) => groups.some(({ things }) => things.some((thing) => thing.id === each));
  const others = rowsOf(before, items).filter((row) => !isInGroup(row.id));
  const problemOf = (thing) => {
    if (!house) return isAsking ? '' : tiles.noConnection;
    if (!thing) return isAsking ? tiles.asking : tiles.gone;
    if (!canBeChecked(thing)) return texts.cannotCheck;
    return hasValue(thing) ? '' : tiles.noValue;
  };
  const shared = { address: `mirror${pathTo(id)}`, path, change };

  return (
    <>
      <FieldGroup field={field}>
        <div className="grid min-w-0 grid-cols-1 gap-3">
          {!house && isAsking && <p className="text-small text-soft">{tiles.isAsking}</p>}
          {problem && (
            <Notice tone="amber" action={<Button onClick={reload}>{shell.tryAgain}</Button>}>
              <p>{problem}</p>
              <OpenLink to="connections/homeAssistant">{texts.toConnection}</OpenLink>
            </Notice>
          )}
          {groups.length > 0 && <ul className="divide-y divide-line">{groups.map((group) => <Group key={group.id} {...{ group, items, ...shared }} />)}</ul>}
          <Others {...{ rows: others, house, names, problemOf, ...shared }} />
          {house && <Button icon={Plus} className="justify-self-start" onClick={() => setIsAdding(true)}>{texts.add}</Button>}
        </div>
      </FieldGroup>
      {isAdding && (
        <ThingPicker
          title={texts.add}
          offers={canBeChecked}
          said={texts.isAdded}
          chosenIds={items.map(({ entityId }) => entityId)}
          onAdd={(thing) => change((list, all) => addThings(list, all, [thing.id]))}
          onClose={() => {
            setIsAdding(false);
            reload(); // the sheet can know something that is newer than this form
          }}
        />
      )}
    </>
  );
};
