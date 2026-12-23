import { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowLeftRight, ArrowRight, ArrowUp, ChevronDown, ChevronUp, Minus, Move, Plus, Scaling, SlidersHorizontal, Trash2,
} from 'lucide-react';
import { forgetWanted, route } from '../../app/route.js';
import { iconOf } from '../../modules/icons.js';
import { MODULES } from '../../modules/index.js';
import { useStore } from '../../settings/createStore.js';
import { pathTo } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { Button, IconButton } from '../../ui/Button.jsx';
import { NotSaved } from '../../ui/Field.jsx';
import { More } from '../../ui/List.jsx';
import { ChoiceField } from '../../ui/fields.jsx';
import { fieldClass } from '../../ui/styles.js';
import { SidePanel } from './SidePanel.jsx';
import { setTool } from './actions.js';
import { ownerOf, placesAt, placesPath } from './parts.js';
import { WIDE, useMedia } from './useMedia.js';

// The settings of the chosen part, and where it stands.

// One number of the place. What is typed counts when somebody leaves the field or presses Enter, else a part would jump around at
// every digit.
const Cell = ({ label, path, value, isChanged, min, max, onStep, onSet }) => {
  const id = useId();
  const { shell } = useTexts();
  const [typed, setTyped] = useState(null);
  const [isWrong, setIsWrong] = useState(false);
  const take = () => {
    if (typed === null) return;
    const number = /^\s*\d+\s*$/.test(typed) ? Number(typed) : NaN;
    const isFine = number >= min && number <= max;
    setIsWrong(!isFine);
    if (!isFine) return;
    setTyped(null);
    if (number !== value) onSet(number);
  };
  const step = (by) => {
    setTyped(null);
    setIsWrong(false);
    onStep(by);
  };
  return (
    <div data-setting={path} className="min-w-0">
      <div className="relative">
        <label htmlFor={id} className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-label text-soft">{label}</label>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-invalid={isWrong || undefined}
          aria-describedby={isWrong ? `${id}-wrong` : undefined}
          value={typed ?? value}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={take}
          onKeyDown={(event) => {
            const by = { ArrowUp: 1, ArrowDown: -1 }[event.key];
            if (event.key === 'Enter') take();
            if (!by) return;
            event.preventDefault();
            step(by);
          }}
          className={`${fieldClass({ isChanged, isWrong })} pr-9 text-right font-semibold`}
        />
        {/* For the mouse. The arrow keys do the same in the field. */}
        <span aria-hidden className="absolute inset-y-0 right-1.5 grid content-center text-soft">
          {[[ChevronUp, 1], [ChevronDown, -1]].map(([Icon, by]) => (
            <span key={by} role="presentation" onClick={() => step(by)} className="grid h-[18px] w-6 cursor-pointer place-items-center rounded hover:text-ink"><Icon size={16} /></span>
          ))}
        </span>
      </div>
      {isWrong && <p id={`${id}-wrong`} className="mt-1 text-small font-semibold text-red">{shell.between(min, max)}</p>}
    </div>
  );
};

const CELLS = { x: 'moved', y: 'moved', w: 'size', h: 'size' };
const PLACE = ['x', 'y'];
const SIZE = ['w', 'h'];

// Whether a part stands somewhere else, or has another size, than the mirror has it on this side. A part can hang on both.
const isChangedAt = ({ saved, side, places }, id, names) => {
  const before = placesAt(saved, side).find((each) => each.id === id);
  const now = places.find((each) => each.id === id);
  return Boolean(before) && names.some((name) => before[name] !== now[name]);
};

//   only  the names of the numbers
const Cells = ({ id, now, actions, only = Object.keys(CELLS) }) => {
  const { texts, places, grid, side, least } = now;
  const place = places.find((each) => each.id === id);
  const box = useRef(null);
  const { wanted, address } = useStore(route);
  const small = least(id);
  const limits = { x: [1, grid.columns - place.w + 1], y: [1, grid.rows - place.h + 1], w: [Math.min(small.w, place.w), grid.columns], h: [Math.min(small.h, place.h), grid.rows] };
  // Somebody comes from "Weather: moved". The address follows a moment after the wish.
  const aim = only.find((name) => wanted?.address === address && wanted.key.endsWith(` ${CELLS[name]}`));
  useEffect(() => {
    if (!aim) return;
    const field = box.current.children[only.indexOf(aim)].querySelector('input');
    field.focus();
    field.scrollIntoView({ block: 'center' });
    forgetWanted();
  }, [aim, only]);

  const isSize = (name) => CELLS[name] === 'size';
  return (
    <div ref={box} className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(8rem,40%)),1fr))] gap-2.5">
      {only.map((name) => (
        <Cell
          key={name}
          label={texts.cells[name]}
          path={`${placesPath(side)}${pathTo(id, name)}`}
          value={isSize(name) ? place[name] : place[name] + 1}
          isChanged={isChangedAt(now, id, isSize(name) ? SIZE : PLACE)}
          min={limits[name][0]}
          max={limits[name][1]}
          onStep={(by) => (isSize(name) ? actions.stretch(id, { [name]: by }) : actions.move(id, { x: 0, y: 0, [name]: by }))}
          onSet={(number) => (isSize(name) ? actions.stretchTo(id, { [name]: number }) : actions.moveTo(id, { x: place.x, y: place.y, [name]: number - 1 }))}
        />
      ))}
    </div>
  );
};

const ToolButton = ({ icon, name, now }) => {
  const isOpen = now.open.tool === name;
  return <Button icon={icon} aria-expanded={isOpen} onClick={() => setTool(isOpen ? null : name)} className={`min-w-0 !gap-1.5 !px-1 min-[1000px]:max-[1279px]:[&>svg]:hidden ${isOpen ? 'border-pink bg-pink/10' : ''}`}>{now.texts.tools[name]}</Button>;
};
const Hint = ({ children }) => <p className="text-small text-soft">{children}</p>;

const MoveTool = ({ id, now, actions, isWide }) => {
  const { texts } = now;
  const arrow = (Icon, name, by, className) => <Button icon={Icon} aria-label={texts.arrows[name]} title={texts.arrows[name]} onClick={() => actions.move(id, by)} className={`!px-0 ${className}`} />;
  return (
    <>
      <div className="grid grid-cols-[repeat(3,minmax(0,3.5rem))] justify-center gap-1.5">
        {arrow(ArrowUp, 'up', { x: 0, y: -1 }, 'col-start-2')}
        {arrow(ArrowLeft, 'left', { x: -1, y: 0 }, 'col-start-1')}
        {arrow(ArrowDown, 'down', { x: 0, y: 1 }, '')}
        {arrow(ArrowRight, 'right', { x: 1, y: 0 }, '')}
      </div>
      {isWide ? <Hint>{texts.moveHint}</Hint> : <Cells {...{ id, now, actions }} only={PLACE} />}
    </>
  );
};

const SwapTool = ({ id, now, actions }) => {
  const { texts, places, nameOf, typeOf } = now;
  const others = places.filter((each) => each.id !== id);
  return (
    <>
      <Hint>{others.length ? texts.swapHint : texts.swapNone}</Hint>
      <div className="flex flex-wrap gap-2">
        {others.map((each) => <Button key={each.id} icon={iconOf(typeOf(each.id))} aria-label={texts.swapWith(nameOf(each.id))} onClick={() => actions.swapWith(id, each.id)}>{nameOf(each.id)}</Button>)}
      </div>
    </>
  );
};

const SizeTool = ({ id, now, actions, isWide }) => {
  const { texts } = now;
  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7.5rem),1fr))] gap-2">
        {Object.entries(texts.sizes).map(([name, text]) => <Button key={name} onClick={() => actions.setSize(id, name)}>{text}</Button>)}
        <Button icon={Minus} onClick={() => actions.grow(id, -1)}>{texts.smaller}</Button>
        <Button icon={Plus} onClick={() => actions.grow(id, 1)}>{texts.larger}</Button>
      </div>
      {!isWide && <Cells {...{ id, now, actions }} only={SIZE} />}
    </>
  );
};
const TOOLS = { move: MoveTool, swap: SwapTool, size: SizeTool };

const PlaceAndSize = ({ id, now, actions }) => {
  const { texts, open } = now;
  const isWide = useMedia(WIDE);
  const { wanted } = useStore(route);
  const isChanged = isChangedAt(now, id, [...PLACE, ...SIZE]);
  // On a phone the numbers stand behind the buttons.
  useEffect(() => {
    if (isWide || !wanted || open.tool) return;
    if (wanted.key === `mirror/${id} ${CELLS.x}`) setTool('move');
    if (wanted.key === `mirror/${id} ${CELLS.w}`) setTool('size');
  }, [isWide, wanted, open.tool, id]);
  const Tool = TOOLS[open.tool];
  return (
    <div role="group" aria-labelledby="mirror-place" className="grid gap-2.5">
      <div className={`flex flex-wrap items-center justify-between gap-x-3 ${isWide || isChanged ? '' : 'sr-only'}`}>
        <h3 id="mirror-place" className="text-label font-semibold">{texts.placeAndSize}</h3>
        {isChanged && <NotSaved />}
      </div>
      {isWide && <Cells {...{ id, now, actions }} />}
      <div className="flex flex-wrap gap-2 [&>*]:flex-auto">
        <ToolButton icon={Move} name="move" now={now} />
        <ToolButton icon={ArrowLeftRight} name="swap" now={now} />
        <ToolButton icon={Scaling} name="size" now={now} />
      </div>
      {Tool && <Tool {...{ id, now, actions, isWide }} />}
    </div>
  );
};

export const PartPanel = ({ now, actions }) => {
  const { tree, chosen: id, texts, nameOf, typeOf, places, side } = now;
  const type = typeOf(id);
  const { Form, Details } = MODULES[type] ?? {};
  const isPlaced = places.some((each) => each.id === id);
  const align = isPlaced ? `${placesPath(side)}${pathTo(id, 'align')}` : pathTo('modules', ownerOf(tree, id), 'config', 'pages', id, 'align');
  const path = pathTo('modules', id, 'config');
  return (
    <SidePanel
      now={now}
      icon={iconOf(type)}
      title={nameOf(id)}
      action={isPlaced && <IconButton icon={Trash2} label={texts.takeOff(nameOf(id))} onClick={() => actions.takeOff(id)} />}
    >
      {!isPlaced && <Hint>{texts.inTurn}</Hint>}
      {Form && <Form key={id} id={id} path={path} />}
      {Details && <Button icon={SlidersHorizontal} to={`mirror/${id}`} className="justify-self-start">{texts.everything}</Button>}
      {isPlaced && <PlaceAndSize key={`${id} place`} {...{ id, now, actions }} />}
      <More><ChoiceField path={align} /></More>
    </SidePanel>
  );
};
