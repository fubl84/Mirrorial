import { useEffect, useMemo, useRef, useState } from 'react';
import LiveMirror from '../../mirror/LiveMirror.jsx';
import { asDrawn, placesOf } from '../../mirror/bridge.js';
import { iconOf } from '../../modules/index.js';
import { isSame } from '../../settings/merge.js';
import { choose, designer } from './actions.js';
import { ownerOf, withPageShown, withPlaces } from './parts.js';
import { photoOf } from './photo.js';
import { WIDE, useMedia } from './useMedia.js';
import { usePull } from './usePull.js';

// The live picture with the parts on it that can be moved. While a part is moved the picture stays as it is, and a copy of the part
// follows the pointer. While an edge is pulled the picture changes with it.

const SIDES_OF = { nw: [0, 0], n: [0.5, 0], ne: [1, 0], w: [0, 0.5], e: [1, 0.5], sw: [0, 1], s: [0.5, 1], se: [1, 1] };
const INSIDE = 10; // px of a handle that lie on the part at most, so that the part itself can be taken too
const LABEL = 220; // px, how wide it can get

const inPercent = ({ x, y, w, h }, { width, height }) => ({ left: `${(x / width) * 100}%`, top: `${(y / height) * 100}%`, width: `${(w / width) * 100}%`, height: `${(h / height) * 100}%` });
const holds = ({ x, y, w, h }, at) => at.x >= x && at.x <= x + w && at.y >= y && at.y <= y + h;
const middleOf = ({ x, y, w, h }) => ({ x: x + w / 4, y: y + h / 4, w: w / 2, h: h / 2 });

const useWidth = (ref) => {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) => setWidth(contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return width;
};

// Which edges a handle pulls, in cells.
const boxAfter = (name, part, { x, y }) => {
  const box = { ...part };
  if (name.includes('w')) Object.assign(box, { x: part.x + x, w: part.w - x });
  if (name.includes('e')) box.w = part.w + x;
  if (name.includes('n')) Object.assign(box, { y: part.y + y, h: part.h - y });
  if (name.includes('s')) box.h = part.h + y;
  return box;
};

const Handles = ({ rect, scale, onPress }) => {
  const isWide = useMedia(WIDE);
  const [width, height] = [rect.w * scale, rect.h * scale];
  // As large as a finger where they do not cover each other.
  const size = Math.max(24, Math.min(isWide ? 44 : 32, Math.min(width, height) / 2));
  const out = size / 2 - Math.min(INSIDE, Math.min(width, height) / 4);
  const fits = (across, down) => (across !== 0.5 || width > 3 * 24) && (down !== 0.5 || height > 3 * 24);
  return Object.entries(SIDES_OF).filter(([, [across, down]]) => fits(across, down)).map(([name, [across, down]]) => (
    <span
      key={name}
      data-handle={name}
      aria-hidden
      onPointerDown={(event) => onPress(event, name)}
      className="absolute grid touch-none place-items-center"
      style={{
        width: size, height: size, cursor: `${name}-resize`, left: `calc(${across * 100}% + ${(across - 0.5) * 2 * out - size / 2}px)`, top: `calc(${down * 100}% + ${(down - 0.5) * 2 * out - size / 2}px)`,
      }}
    >
      {/* The square stands on the corner itself. */}
      <span className="pointer-events-none h-[13px] w-[13px] rounded-[3px] border-2 border-pink bg-white" style={{ transform: `translate(${-(across - 0.5) * 2 * out}px, ${-(down - 0.5) * 2 * out}px)` }} />
    </span>
  ));
};

const clamp = (value, least, most) => Math.min(Math.max(value, least), most);

// What would happen, below the part under the pointer. It begins at its left or ends at its right edge, and stays on the picture.
const Label = ({ rect, by, scale, width, isQuiet, children }) => {
  const [left, right] = [rect.x * scale + by.x, width - (rect.x + rect.w) * scale - by.x];
  const [side, place] = left > right ? ['right', right] : ['left', left];
  const most = Math.min(LABEL, width);
  return (
    <p
      className={`pointer-events-none absolute z-20 w-max rounded-lg px-2.5 py-1 text-small font-bold ${isQuiet ? 'bg-raised text-ink' : 'bg-pink text-onpink'}`}
      style={{ maxWidth: most, top: (rect.y + rect.h) * scale + by.y + 6, [side]: clamp(place, 0, width - most) }}
    >
      {children}
    </p>
  );
};

// The part under the pointer.
const Flying = ({ move, name, icon: Icon, size }) => {
  const box = useRef(null);
  const { photo, rect, by } = move;
  useEffect(() => {
    if (!photo) return;
    photo.className = 'h-full w-full';
    box.current.replaceChildren(photo);
  }, [photo]);
  return (
    <div className="pointer-events-none absolute z-20" style={{ ...inPercent(rect, size), transform: `translate(${by.x}px, ${by.y}px)` }}>
      <div className="relative grid h-full place-content-center justify-items-center gap-1 overflow-hidden rounded-xl border-2 border-pink bg-black text-small shadow-[0_18px_40px_#000]">
        {photo ? <div ref={box} className="absolute inset-0 overflow-hidden rounded-[10px]" data-photo /> : <><Icon size={20} aria-hidden />{name}</>}
      </div>
    </div>
  );
};

// Safari gives a button no focus when it is pressed. The arrow keys go on from here.
const takeFocus = (button) => { if (document.activeElement !== button) button.focus({ preventScroll: true }); };

const ARROWS = { ArrowUp: ['y', -1], ArrowDown: ['y', 1], ArrowLeft: ['x', -1], ArrowRight: ['x', 1] };

const Parts = ({ now, actions, rectOf, rectsFor, frameOf, size, onPull }) => {
  const { tree, texts, places, grid, chosen, open, nameOf, typeOf } = now;
  const layer = useRef(null);
  const width = useWidth(layer);
  const scale = width / size.width;
  const begin = usePull();
  const [pulled, setPulled] = useState(null); // { id, rect, photo, by, result, places }, `places` as they were when it began
  const move = pulled && isSame(pulled.places, places) ? pulled : null;
  const active = chosen && (places.some(({ id }) => id === chosen) ? chosen : ownerOf(tree, chosen));
  // On a phone the picture is as wide as the page. A thumb that wants to scroll begins on it, so a finger moves only what it has
  // chosen with a tap before.
  const canPull = ({ pointerType }, id) => pointerType === 'mouse' || id === active;
  const cellsIn = ({ x, y }) => ({ x: Math.round((x / width) * grid.columns), y: Math.round((y / width) * (size.width / size.height) * grid.rows) });

  const press = (event, part) => {
    const { id } = part;
    if (!canPull(event, id)) return;
    const rect = rectOf(id);
    let result = null;
    let photo = null;
    const button = event.currentTarget;
    begin(event, {
      onStart: () => {
        choose(tree, id);
        photo = photoOf(frameOf(), rect, size);
      },
      onMove: (by, { clientX, clientY }) => {
        const corner = layer.current.getBoundingClientRect();
        const at = { x: (clientX - corner.left) / scale, y: (clientY - corner.top) / scale };
        const under = places.find((other) => other.id !== id && holds(rectOf(other.id), at));
        const cells = cellsIn(by);
        result = actions.dropAt(id, { x: part.x + cells.x, y: part.y + cells.y }, under ? { id: under.id, isMiddle: holds(middleOf(rectOf(under.id)), at) } : null);
        setPulled({ id, rect, photo, by, result, places });
      },
      onEnd: () => {
        setPulled(null);
        takeFocus(button);
        actions.finish(id, result);
      },
      onCancel: () => setPulled(null),
    });
  };
  const pressHandle = (event, name) => {
    const part = places.find(({ id }) => id === active);
    let next = places;
    let wanted = part;
    begin(event, {
      onMove: (by) => {
        wanted = boxAfter(name, part, cellsIn(by));
        next = actions.pull(active, wanted);
        onPull(next);
      },
      onEnd: () => {
        onPull(null);
        if (wanted.w !== part.w || wanted.h !== part.h) actions.finishSize(active, next, wanted);
      },
      onCancel: () => onPull(null),
    });
  };
  const pressKey = (event, id) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      actions.takeOff(id);
      return;
    }
    const [axis, sign] = ARROWS[event.key] ?? [];
    if (!axis || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    choose(tree, id);
    if (event.shiftKey) actions.stretch(id, { [axis === 'x' ? 'w' : 'h']: sign });
    else actions.move(id, { x: 0, y: 0, [axis]: sign * (event.altKey ? 4 : 1) });
  };
  const click = (event, id) => {
    takeFocus(event.currentTarget);
    if (open.what === 'part' && open.tool === 'swap' && id !== active) actions.swapWith(active, id);
    else if (id !== active) choose(tree, id);
  };

  const target = move && { swap: () => rectOf(move.result.other), place: () => rectsFor(move.result.places, move.id), push: () => rectsFor(move.result.places, move.id) }[move.result.kind]?.();
  const label = move && { swap: () => texts.swapWith(nameOf(move.result.other)), push: () => texts.othersDown, none: () => texts.noRoomHere }[move.result.kind]?.();
  return (
    <div
      ref={layer}
      role="group"
      aria-label={texts.onPicture}
      className="absolute left-0 top-0 w-full select-none"
      style={{ aspectRatio: `${size.width} / ${size.height}` }}
      onClick={(event) => { if (event.target === event.currentTarget) designer.set({ open: { what: 'look' }, note: '' }); }}
    >
      <p id="mirror-keys" className="sr-only">{texts.keys}</p>
      {places.map((part) => (
        <button
          key={part.id}
          type="button"
          data-handle="part"
          data-part={part.id}
          aria-pressed={active === part.id}
          aria-label={texts.part(nameOf(part.id), part)}
          aria-describedby="mirror-keys"
          onPointerDown={(event) => press(event, part)}
          onKeyDown={(event) => pressKey(event, part.id)}
          onClick={(event) => click(event, part.id)}
          className={`absolute cursor-grab rounded-[3px] ${active === part.id ? 'z-10 touch-none' : 'touch-manipulation'} ${move?.id === part.id ? 'border-2 border-dashed border-soft bg-black/65' : 'hover:shadow-[inset_0_0_0_1.5px_theme(colors.pink)]'}`}
          style={inPercent(rectOf(part.id), size)}
        />
      ))}
      {active && !move && (
        <div data-frame={active} className="pointer-events-none absolute z-10 rounded-[2px] border-[2.5px] border-pink shadow-[0_0_0_4px_rgba(255,139,191,0.2)] [&>*]:pointer-events-auto" style={inPercent(rectOf(active), size)}>
          {width > 0 && <Handles rect={rectOf(active)} scale={scale} onPress={pressHandle} />}
        </div>
      )}
      {target && <div className="pointer-events-none absolute z-10 rounded-lg border-2 border-pink bg-pink/10" style={inPercent(target, size)} />}
      {move && <Flying {...{ move, size }} name={nameOf(move.id)} icon={iconOf(typeOf(move.id))} />}
      {label && <Label {...{ scale, width }} rect={move.rect} by={move.by} isQuiet={move.result.kind === 'none'}>{label}</Label>}
    </div>
  );
};

export const Stage = ({ now, actions }) => {
  const { tree, side, grid, gap, chosen, places, sizeOf } = now;
  const { width, height } = sizeOf(side);
  const size = useMemo(() => ({ width, height }), [width, height]);
  const [drawn, setDrawn] = useState([]);
  const [edge, setEdge] = useState(null); // { before, after }, the places while an edge is pulled
  const stretched = edge && isSame(edge.before, places) ? edge.after : null;
  const box = useRef(null);

  const shown = useMemo(() => {
    const next = withPageShown(stretched ? withPlaces(tree, side, stretched) : tree, chosen);
    return { ...next, system: { ...next.system, rotation: 0 } }; // `size` is the one after the turn
  }, [tree, side, stretched, chosen]);
  const picture = useMemo(() => <LiveMirror settings={shown} size={size} onRects={setDrawn} />, [shown, size]);

  const calculated = (list) => placesOf({ gridLayouts: { [side]: { ...grid, gap, modules: list } } }, size);
  // What is drawn counts, because at Christmas the display moves the parts a little. While something is pulled the hand is faster,
  // and then it is worked out from what was drawn before.
  const before = useRef(null);
  if (!stretched) before.current = asDrawn(drawn, calculated(places));
  const toDrawn = before.current;
  const rectsFor = (list, id) => toDrawn(calculated(list).find((each) => each.id === id));
  const rectOf = (id) => (stretched ? null : drawn.find((each) => each.id === id)) ?? rectsFor(stretched ?? places, id);
  return (
    <div className="mx-auto w-full" style={{ maxWidth: `calc(max(240px, (100dvh - 320px) * ${width / height}) + 16px)` }}>
      <div className="rounded-[14px] bg-[#10141f] p-2 shadow-[0_0_0_1px_#2b3348,0_24px_60px_rgba(0,0,0,0.6)]">
        <div ref={box} className="relative">
          {/* Without the live picture the names stand in the boxes, and in full in the list. */}
          <div data-may-cut>{picture}</div>
          <Parts {...{ now, actions, rectOf, rectsFor, size }} frameOf={() => box.current.querySelector('iframe')} onPull={(after) => setEdge(after && { before: places, after })} />
        </div>
      </div>
    </div>
  );
};
