// What the page and the live picture say to each other. The picture is the display app in a frame, its half of this is
// display_app/lib/preview_main.dart.
//
//   page  -> frame  { to: 'mirror', type: 'show', seq, width, height, cut, config }     cut: { x, y, w, h }, or null for all
//   frame -> page   { from: 'mirror', type: 'ready' }
//   frame -> page   { from: 'mirror', type: 'shown', seq, rects: [{ id, x, y, w, h }] }
//   frame -> page   { from: 'mirror', type: 'moved', rects }                            later, when a party begins or is over
//   page  -> frame  { to: 'mirror', type: 'notes' }                                     a note has come or gone, so it asks for them
//   frame -> page   { from: 'mirror', type: 'ask', id, method, path, body }
//   page  -> frame  { to: 'mirror', type: 'answer', id, status, body }                  status 0: the mirror does not answer
//
// All lengths are points of the mirror.

// Everything else gets no answer. So the picture can neither change something nor pass for the display on the wall.
const QUESTIONS = new Set([
  'GET /api/display/context',
  'GET /api/display/calendar/events',
  'GET /api/display/weather',
  'GET /api/display/air',
  'GET /api/display/notes',
  'GET /api/ha/entities',
  'POST /api/display/travel-time',
  'POST /api/display/departures',
]);

// The path as the mirror gets it, or null when the picture may not ask this.
export const readQuestion = ({ method, path }) => {
  let address;
  try {
    address = new URL(path, 'http://mirror');
  } catch (error) {
    return null;
  }
  if (address.host !== 'mirror' || !QUESTIONS.has(`${method} ${address.pathname}`)) {
    return null;
  }
  address.searchParams.delete('shown'); // with it, the backend takes the question for a sign of life from the wall
  return `${address.pathname}${address.search}`;
};

const PATIENCE = 20000;

// A new picture goes out only when the last one is drawn.
//   ask(method, path, body)  resolves with { status, body }
//   onShown(rects)           a picture is drawn, or everything in it has moved
//   onLate()                 one is not drawn after 20 seconds: its files do not come, or the frame has died, as it can on a phone
//                            that runs out of memory
export const connectPicture = ({ getFrame, ask, onShown, onLate }) => {
  let newest = null;
  let isNew = false;
  let isReady = false;
  let drawing = 0;
  let seq = 0;
  let timer = null;

  const expect = () => { timer ??= setTimeout(onLate, PATIENCE); };

  const tell = (message) => getFrame()?.postMessage({ to: 'mirror', ...message }, window.location.origin);

  const send = () => {
    if (isReady && isNew && !drawing) {
      seq += 1;
      drawing = seq;
      isNew = false;
      tell({ type: 'show', seq, ...JSON.parse(newest) });
    }
  };

  const answer = async ({ id, method, path, body: question }) => {
    const allowed = readQuestion({ method, path });
    if (allowed) {
      const { status, body } = await ask(method, allowed, question);
      tell({ type: 'answer', id, status, body });
    }
  };

  const onMessage = ({ origin, source, data }) => {
    if (origin !== window.location.origin || source !== getFrame() || data?.from !== 'mirror') {
      return;
    }
    if (data.type === 'ready') {
      isReady = true;
      isNew = newest !== null;
      drawing = 0;
      send();
    } else if (data.type === 'shown' && data.seq === drawing) {
      drawing = 0;
      clearTimeout(timer);
      timer = null;
      onShown(data.rects);
      if (isNew) {
        expect();
        send();
      }
    } else if (data.type === 'moved' && !drawing && !isNew) {
      onShown(data.rects); // the same settings, but a party has begun or is over
    } else if (data.type === 'ask') {
      answer(data);
    }
  };
  window.addEventListener('message', onMessage);

  return {
    show(picture) {
      const text = JSON.stringify(picture);
      if (text !== newest) {
        newest = text;
        isNew = true;
        expect();
        send();
      }
    },
    // A frame that is not ready yet asks for them by itself.
    showNotes() { if (isReady) tell({ type: 'notes' }); },
    close() {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
    },
  };
};

// The mirror as somebody in front of it sees it. The display reports its size from before the turn.
export const uprightSize = (reported, rotation) => {
  if (!reported?.width || !reported?.height) {
    return { width: 1080, height: 1920 };
  }
  const { width, height } = reported;
  return Math.round((rotation || 0) / 90) % 2 ? { width: height, height: width } : { width, height };
};

// Where something lies on the mirror, for the style of an element over it.
export const inPercent = ({ x, y, w, h }, { width, height }) => ({ left: `${(x / width) * 100}%`, top: `${(y / height) * 100}%`, width: `${(w / width) * 100}%`, height: `${(h / height) * 100}%` });

const layoutFor = (display, { width, height }) => display.gridLayouts[width > height ? 'landscape' : 'portrait'];

// Where the parts belong, as display_app/lib/widgets/flex_grid.dart works it out. At Christmas the display moves them a little,
// so the places that the picture reports are the better ones as soon as they are there.
export const placesOf = (display, size) => {
  const { columns, rows, gap, modules } = layoutFor(display, size);
  const cellWidth = Math.max(1, (size.width - (columns + 1) * gap) / columns);
  const cellHeight = Math.max(1, (size.height - (rows + 1) * gap) / rows);
  return modules.map(({ id, x, y, w, h }) => ({
    id,
    x: gap + x * (cellWidth + gap),
    y: gap + y * (cellHeight + gap),
    w: w * cellWidth + (w - 1) * gap,
    h: h * cellHeight + (h - 1) * gap,
  }));
};

// On a festive day the display needs room at the bottom (display_app/lib/festive/room.dart): it cuts off what reaches into it, or
// moves everything up. It does the same with all that is at one height, so from where the parts are drawn follows where any other
// place would be drawn.
//   drawn, calculated  [{ id, x, y, w, h }] of the same picture
//   -> (rect) => rect
export const asDrawn = (drawn, calculated) => {
  const heights = calculated.flatMap(({ id, y, h }) => {
    const seen = drawn.find((each) => each.id === id);
    return seen ? [[y, seen.y], [y + h, seen.y + seen.h]] : [];
  }).sort(([a], [b]) => a - b);
  const isNear = (a, b) => Math.abs(a - b) < 1;
  const lowest = Math.max(...heights.map(([, to]) => to));
  const known = [[0, 0], ...heights];
  const moved = (y) => {
    const next = known.findIndex(([from]) => from >= y);
    const [[y0, to0], [y1, to1]] = next > 0 ? [known[next - 1], known[next]] : [known[0], known.at(-1)];
    return y1 === y0 ? to1 : to0 + ((y - y0) * (to1 - to0)) / (y1 - y0);
  };
  const isUsual = heights.every(([from, to]) => isNear(from, to));
  const isCut = heights.every(([from, to]) => isNear(from, to) || isNear(to, lowest));
  const heightOf = (isUsual && ((y) => y)) || (isCut && ((y) => Math.min(y, lowest))) || moved;
  return ({ y, h, ...rest }) => ({ ...rest, y: heightOf(y), h: heightOf(y + h) - heightOf(y) });
};

const isPlaceOf = (id) => (module) => module.id === id || (module.config.modules || []).some((page) => page.id === id);

// The part on the mirror that shows the module `id`: the module itself, or the part that takes turns and has it as a page.
export const findPart = (display, size, id) => layoutFor(display, size).modules.find(isPlaceOf(id)) || null;

// All parts that the mirror shows, also the pages of the ones that take turns.
export const partsOnWall = (display, reported) => layoutFor(display, uprightSize(reported, display.system.rotation)).modules.flatMap((module) => [module, ...(module.config.modules ?? [])]);

// A part that takes turns stays at the page `id`. Everything else is as it was.
export const withPageHeld = (display, id) => {
  const holdPage = (module) => (module.id !== id && isPlaceOf(id)(module)
    ? { ...module, config: { ...module.config, modules: module.config.modules.filter((page) => page.id === id) } }
    : module);
  return {
    ...display,
    gridLayouts: Object.fromEntries(Object.entries(display.gridLayouts)
      .map(([name, layout]) => [name, { ...layout, modules: layout.modules.map(holdPage) }])),
  };
};
