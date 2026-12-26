import { useEffect, useState } from 'react';
import { Eye, Power } from 'lucide-react';
import { seenOf } from '../../../../backend/src/settings/forDisplay.mjs';
import { api } from '../../app/api.js';
import { checkMirror, mirror } from '../../app/mirror.js';
import { route } from '../../app/route.js';
import LiveMirror from '../../mirror/LiveMirror.jsx';
import { inPercent } from '../../mirror/bridge.js';
import { MODULES, iconOf } from '../../modules/index.js';
import { useStore } from '../../settings/createStore.js';
import { useSetting, useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { IconTile } from '../../ui/Lead.jsx';
import { List, Row } from '../../ui/List.jsx';
import { Page } from '../../ui/Page.jsx';
import { ActionProblem } from '../../ui/Panel.jsx';
import { ChoiceField, SwitchField, TextField } from '../../ui/fields.jsx';
import { useRun } from '../../ui/useRun.js';
import { designer, useDesigner } from './actions.js';
import { byPosition } from './layout.js';
import { pagesOf } from './parts.js';
import { LIGHTS, TIMES, isOffBefore } from './times.js';

const SEEN = { morning: 'seenMorning', day: 'seenDay', night: 'seenNight' };
// Below each other there is no room for the frame of a card.
const ONLY_WIDE = 'max-xl:border-0 max-xl:bg-transparent max-xl:!p-0';

const Choice = ({ time, onChoose }) => {
  const { mirror: { times: texts } } = useTexts();
  const { starts } = useSettings().draft.scenes;
  return (
    <div role="group" aria-label={texts.title} className="grid grid-cols-3 rounded-control border border-control px-[3px]">
      {TIMES.map((each) => (
        <button key={each} type="button" aria-pressed={time === each} onClick={() => onChoose(each)} className="group flex min-h-[52px] min-w-0 items-center rounded-control">
          <span className="grid min-h-[46px] min-w-0 flex-1 content-center rounded-[10px] text-label font-semibold leading-tight text-soft group-aria-pressed:bg-raised group-aria-pressed:text-ink group-aria-pressed:shadow-[inset_0_0_0_1px_theme(colors.pink)]">
            <span>{texts.names[each]}</span> <span className="text-small font-normal">{texts.from(starts[each])}</span>
          </span>
        </button>
      ))}
    </div>
  );
};

// The mirror as it is at this time. What is not seen then is an empty frame at its place. Without a time it shows everything.
const Picture = ({ time, now }) => {
  const { answer } = useStore(mirror);
  const [drawn, setDrawn] = useState([]);
  const { tree, hangs, sizeOf, nameOf } = now;
  const isUnseen = ({ id }) => time && tree.modules[id] && !seenOf(tree.modules, id)[time];
  const held = time ? { settings: { ...tree, scenes: { ...tree.scenes, enabled: true } }, now: { scene: time, until: null } } : { settings: tree };
  return (
    <div data-may-cut className="overflow-hidden rounded-[18px] border border-line bg-raised/60 p-1.5 xl:p-2">
      <div className="overflow-hidden rounded-xl">
        <LiveMirror {...held} size={answer?.mirror} onRects={setDrawn}>
          {drawn.filter(isUnseen).map(({ id, ...place }) => (
            <span key={id} data-unseen={id} className="absolute grid place-items-center overflow-hidden rounded-lg border border-dashed border-control bg-black text-center text-tiny text-soft" style={inPercent(place, sizeOf(hangs))}>{nameOf(id)}</span>
          ))}
        </LiveMirror>
      </div>
    </div>
  );
};

// A switch for each tile, from top to bottom, and for each slide in the place of its Slides.
const Tiles = ({ time, now }) => {
  const texts = useTexts();
  const { mirror: { settings: labels, times: words } } = texts;
  const { tree, places, nameOf, typeOf } = now;
  const isThere = ({ id }) => tree.modules[id];
  const rows = [...places].sort(byPosition).filter(isThere).flatMap(({ id }) => (typeOf(id) === 'module_rotator' ? pagesOf(tree, id).filter(isThere).map((page) => ({ id: page.id, isSlide: true })) : { id }));
  const slides = rows.filter(({ isSlide }) => isSlide);
  const helpOf = (id) => {
    const type = typeOf(id);
    const isOneOfMore = slides.filter((slide) => typeOf(slide.id) === type).length > 1;
    return [isOneOfMore && MODULES[type]?.summary?.(tree.modules[id].config, texts), words.inSlides].filter(Boolean).join(', ');
  };
  return (
    <Card title={labels[SEEN[time]]} className={ONLY_WIDE}>
      <ul aria-label={labels[SEEN[time]]} className="xl:divide-y xl:divide-line">
        {rows.map(({ id, isSlide }) => (
          <li key={id} className="flex items-center gap-3.5">
            <span className="max-xl:hidden"><IconTile icon={iconOf(typeOf(id))} /></span>
            <div className="min-w-0 flex-1"><SwitchField key={time} path={`/modules/${id}/seen/${time}`} label={nameOf(id)} help={isSlide ? helpOf(id) : undefined} /></div>
          </li>
        ))}
      </ul>
    </Card>
  );
};

const Night = () => {
  const { mirror: { times: texts } } = useTexts();
  const { festive, system: { power } } = useSettings().draft;
  const celebrates = festive.christmas.enabled || festive.birthday.enabled;
  return (
    <>
      <ChoiceField path="/scenes/nightLight" label={texts.light} options={LIGHTS.map((light) => [light, texts.lights[light]])} />
      <p className="text-small text-soft">{texts.still}{celebrates && ` ${texts.celebrates}`}</p>
      {power.autoShutdownEnabled && (
        <div className="-mb-2.5 border-t border-line">
          <List label={texts.offLabel}><Row to="system" lead={<IconTile icon={Power} />} title={texts.goesOff(power.autoShutdownTime)} sub={texts.inSystem} /></List>
        </div>
      )}
    </>
  );
};

const Start = ({ time }) => {
  const { mirror: { times: texts } } = useTexts();
  const { scenes: { starts }, system: { power } } = useSettings().draft;
  const path = `/scenes/starts/${time}`;
  const isOff = time === 'night' && power.autoShutdownEnabled && isOffBefore(starts, power.autoShutdownTime);
  return (
    <div>
      <TextField key={time} path={path} type="time" label={texts.begins} error={useSetting(path).error === 'out_of_range' && texts.order} />
      {isOff && <p className="mt-1.5 text-small font-semibold text-amber">{texts.isOff(starts.night)}</p>}
    </div>
  );
};

// Shows it on the wall for one hour, as it is saved. The mirror ends it by itself, and every phone sees it and can end it.
const OneHour = ({ time, held }) => {
  const { mirror: { times: texts }, format } = useTexts();
  const { saved, changes } = useSettings();
  const { busy, problem, run } = useRun();
  if (!saved.scenes.enabled) return null;
  const isRunning = held?.scene === time;
  const until = isRunning && texts.until(format.clock(held.until));
  const press = () => run('now', async () => {
    const { until: end } = await api.post('/scenes/now', { scene: isRunning ? null : time });
    await checkMirror();
    announce(end ? texts.until(format.clock(end)) : texts.stopped);
  });
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {until && <p className="min-w-0 flex-1 basis-40 font-semibold">{until}</p>}
      <Button icon={isRunning ? undefined : Eye} isWaiting={Boolean(busy)} onClick={press} className={isRunning ? '' : 'max-xl:w-full'}>{isRunning ? texts.stop : texts.hour}</Button>
      {!isRunning && <p className="w-full text-small text-soft">{changes.length ? texts.asSaved : texts.hourHelp}</p>}
      {problem && <div className="w-full"><ActionProblem text={problem} /></div>}
    </div>
  );
};

// A link to a setting says with its last word which time of day it is about: "nightStarts", "seenMorning".
const timeIn = (wanted) => /(morning|day|night)[^ ]*$/i.exec(wanted?.key ?? '')?.[1].toLowerCase();

// What the mirror shows in the morning, by day and at night.
export const TimesPage = () => {
  const now = useDesigner();
  const { wanted } = useStore(route);
  const { changes } = useSettings();
  const { answer } = useStore(mirror);
  const held = answer?.mirror.now;
  const [chosen, setTime] = useState(null);
  const time = chosen ?? held?.scene ?? TIMES[0];
  const { texts: { title, times: texts }, tree, hangs } = now;
  // A link can lead to something that was changed before the times were switched off.
  const isOpen = tree.scenes.enabled || changes.some(({ address, label }) => address.startsWith('mirror/times') && label !== 'times');

  useEffect(() => designer.set({ side: null }), []); // these pages speak of the mirror as it hangs
  useEffect(() => { if (timeIn(wanted)) setTime(timeIn(wanted)); }, [wanted]);
  useEffect(() => { if (held) setTime((now) => now ?? held.scene); }, [held]); // it stays open when the hour is over
  return (
    <Page address="mirror/times" title={texts.title} sub={texts.sub} back={{ to: 'mirror', label: title }}>
      <div className="grid min-w-0 grid-cols-1 items-start gap-3.5 xl:grid-cols-[372px_minmax(0,1fr)_minmax(0,1fr)] xl:grid-rows-[auto_auto_1fr_auto] xl:gap-[18px]">
        <div className="min-w-0 xl:col-span-2 xl:col-start-2"><Card className={ONLY_WIDE}><SwitchField path="/scenes/enabled" help={tree.scenes.enabled ? undefined : texts.off} /></Card></div>
        {isOpen && <div className="min-w-0 xl:col-span-2 xl:col-start-2"><Choice time={time} onChoose={setTime} /></div>}
        {/* Beside each other, as long as the names fit. */}
        <div className="flex min-w-0 flex-wrap items-start gap-4 xl:contents">
          <div className={`min-w-0 xl:col-start-1 xl:row-span-3 xl:row-start-1 xl:w-full xl:max-w-none ${hangs === 'landscape' ? 'w-full' : 'w-[42%] max-w-[300px]'}`}><Picture time={isOpen && time} now={now} /></div>
          <div className="min-w-0 flex-1 basis-[11.5rem] xl:col-start-2 xl:row-start-3">{isOpen ? <Tiles time={time} now={now} /> : <p className="text-small text-soft md:hidden">{texts.sub}</p>}</div>
        </div>
        {isOpen && <div className="min-w-0 xl:col-start-1 xl:row-start-4 empty:hidden"><OneHour time={time} held={held} /></div>}
        {isOpen && <div className="min-w-0 xl:col-start-3 xl:row-start-3"><Card><div className="grid grid-cols-1 gap-4"><Start time={time} />{time === 'night' && <Night />}</div></Card></div>}
      </div>
    </Page>
  );
};
