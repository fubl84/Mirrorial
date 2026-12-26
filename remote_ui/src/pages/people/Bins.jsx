import { useRef, useState } from 'react';
import { CalendarDays, Link, Pencil } from 'lucide-react';
import { goToSetting } from '../../app/route.js';
import { useNames } from '../../app/useNames.js';
import { nextDates, usualColorOf } from '../../../../backend/src/settings/bins.mjs';
import { settings, useSettings } from '../../settings/index.js';
import { getAt, newId, pathTo, rowsOf, setAt } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { BinIcon } from '../../ui/BinIcon.js';
import { Button } from '../../ui/Button.jsx';
import { Card, FieldPair } from '../../ui/Card.jsx';
import { FieldGroup } from '../../ui/Field.jsx';
import { IconTile } from '../../ui/Lead.jsx';
import { List, Row } from '../../ui/List.jsx';
import { ColorField, DateField, SelectField, TextField } from '../../ui/fields.jsx';
import { useField } from '../../ui/useField.js';
import { RemoveThing, Removed } from './Removable.jsx';

const BINS = '/household/bins';
const DAYS_AHEAD = 3;
const DATES = 4;
const MORE_DATES = 8;

const newBin = (id) => ({ id, name: '', color: '', first: '', everyWeeks: 2, moved: [] });

const two = (number) => String(number).padStart(2, '0');
const isoDay = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
const today = () => isoDay(new Date());

const colorOf = ({ name, color }) => color || usualColorOf(name);
// The next collections of one bin, with what is moved at its new place.
const collectionsOf = (bin, count) => nextDates(bin, today(), count + bin.moved.length).map(({ day }) => day).filter(Boolean).sort().slice(0, count);
// -> [[day, bins]] of all of them, the next day first
const daysAhead = (bins) => {
  const all = bins.flatMap((bin) => collectionsOf(bin, DAYS_AHEAD).map((day) => ({ day, bin })));
  return [...new Set(all.map(({ day }) => day))].sort().slice(0, DAYS_AHEAD).map((day) => [day, all.filter((each) => each.day === day).map(({ bin }) => bin)]);
};

// "Today", "Tomorrow", "Wednesday 6 January"
const useDayName = () => {
  const { format } = useTexts();
  return (day) => {
    const now = new Date();
    const near = [0, 1].find((days) => isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days)) === day);
    const text = near === undefined ? format.dayOfWeek(day) : format.inDays(near);
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
};

// ---- One bin ----

// A day as it follows from the first one, and what becomes of it.
//   day    where it is now, '' = there is no collection
//   write  (day) -> void
const Collection = ({ planned, day, write }) => {
  const { people: { bin: t } } = useTexts();
  const nameOf = useDayName();
  const [isOpen, setIsOpen] = useState(false);
  const [typed, setTyped] = useState(null); // { text } while somebody types, because half a date is none
  const box = useRef(null);
  const isMoved = day !== planned;
  const wordsOf = (now) => (now ? t.isMoved(nameOf(now)) : t.isCancelled);
  const choose = (now) => {
    write(now);
    setIsOpen(false);
    box.current.querySelector('[aria-expanded]').focus();
    announce(`${nameOf(planned)}: ${now === planned ? t.asPlanned : wordsOf(now)}`);
  };
  const label = isMoved ? t.change : t.move;
  return (
    <li ref={box} className="py-1.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <p className="min-w-0 flex-1 basis-40">
          <span className={isMoved ? 'block text-soft line-through' : 'block'}>{nameOf(planned)}</span>
          {isMoved && <span className="block font-semibold">{wordsOf(day)}</span>}
        </p>
        <Button kind="quiet" aria-expanded={isOpen} aria-label={`${label}: ${nameOf(planned)}`} onClick={() => setIsOpen(!isOpen)} className="-mr-4">{label}</Button>
      </div>
      {isOpen && (
        <div className="mb-2 mt-1 grid grid-cols-1 gap-3 rounded-xl bg-raised p-3.5">
          <DateField
            autoFocus
            label={t.newDay}
            value={typed?.text ?? (day || planned)}
            onChange={(text) => {
              setTyped({ text });
              if (text) write(text);
            }}
            onBlur={() => setTyped(null)}
          />
          <div className="flex flex-wrap gap-2">
            {day && <Button onClick={() => choose('')}>{t.cancel}</Button>}
            {isMoved && <Button onClick={() => choose(planned)}>{t.asPlanned}</Button>}
          </div>
        </div>
      )}
    </li>
  );
};

const Collections = ({ path }) => {
  const { draft } = useSettings();
  const { people: { bin: t } } = useTexts();
  const [count, setCount] = useState(DATES);
  const field = useField({ path: `${path}/moved`, help: t.datesHelp });
  const dates = nextDates(getAt(draft, path), today(), count);
  // They stay in the order of their days, so that a date that is set back is no change any more.
  const write = (planned) => (day) => field.set([
    ...field.value.filter(({ from }) => from !== planned),
    ...(day === planned ? [] : [{ from: planned, to: day }]),
  ].sort((a, b) => a.from.localeCompare(b.from)));
  return (
    <FieldGroup field={dates.length ? field : { ...field, help: t.datesLater }}>
      <ul className="divide-y divide-line">{dates.map(({ planned, day }) => <Collection key={planned} planned={planned} day={day} write={write(planned)} />)}</ul>
      {dates.length > 0 && <Button kind="quiet" onClick={() => setCount(count + MORE_DATES)} className="-ml-4">{t.more}</Button>}
    </FieldGroup>
  );
};

const Bin = ({ id }) => {
  const { draft } = useSettings();
  const { people } = useTexts();
  const { bin: t, choices } = people;
  const nameOf = useDayName();
  const path = `${BINS}${pathTo(id)}`;
  const bin = getAt(draft, path);
  const [next] = collectionsOf(bin, 1);
  const name = bin.name || people.noName;
  const isOnce = bin.everyWeeks === 0;
  const wordsOf = () => {
    if (!bin.first) return t.noDate;
    if (isOnce) return next ? t.onlyDate(nameOf(next)) : t.isOver(nameOf(bin.first));
    return next ? `${choices.everyWeeks[bin.everyWeeks]}. ${t.nextDate(nameOf(next))}` : t.noDate;
  };
  return (
    <Row id={id} lead={<IconTile icon={BinIcon} color={colorOf(bin)} />} title={name} sub={wordsOf()} isAmber={!next && !(isOnce && bin.first)}>
      <TextField path={`${path}/name`} placeholder={t.nameHint} maxLength={200} />
      <FieldPair>
        <DateField path={`${path}/first`} label={isOnce ? t.onlyDay : undefined} help={isOnce ? t.onlyHelp : t.firstHelp} />
        <SelectField path={`${path}/everyWeeks`} />
      </FieldPair>
      {!isOnce && <Collections path={path} />}
      <ColorField path={`${path}/color`} standard="" help={t.colorHelp} />
      <RemoveThing path={path} name={name} />
    </Row>
  );
};

// ---- All of them ----

// The calendars with bins in them that the mirror reads. -> [id]
const binCalendars = ({ household, sources, services }) => {
  const isRead = (id) => services.google.selectedCalendarIds.includes(id) || sources.some((source) => source.enabled && (id === source.id || id.startsWith(`${source.id}:`)));
  return Object.entries(household.calendarRoles).filter(([id, { info }]) => info === 'bins' && isRead(id)).map(([id]) => id);
};

const Ahead = ({ days, hasCalendar }) => {
  const { people: { bin: t, noName } } = useTexts();
  const nameOf = useDayName();
  return (
    <div className="mb-2 rounded-xl bg-raised px-3.5 py-3">
      <h3 className="text-small font-semibold text-soft">{t.next}</h3>
      <ul className="mt-1.5 grid grid-cols-1 gap-1.5">
        {days.map(([day, bins]) => (
          <li key={day} className="flex flex-wrap gap-x-4">
            <span className="min-w-0 basis-52">{nameOf(day)}</span>
            <span className="flex min-w-0 flex-wrap gap-x-4 font-semibold">
              {bins.map((bin, index) => <span key={bin.id} className="flex min-w-0 items-center gap-1.5">{index > 0 && <span className="sr-only">, </span>}<BinIcon size={18} aria-hidden style={{ color: colorOf(bin) }} className="shrink-0" /><span className="min-w-0 break-words">{bin.name || noName}</span></span>)}
            </span>
          </li>
        ))}
      </ul>
      {hasCalendar && <p className="mt-1.5 text-small text-soft">{t.alsoInCalendar}</p>}
    </div>
  );
};

// When which bin goes out: from a calendar of the waste company, or entered by hand.
//   onAddCalendar  () -> void
export const Bins = ({ onAddCalendar }) => {
  const { people } = useTexts();
  const { bin: t } = people;
  const { saved, draft } = useSettings();
  const names = useNames();
  const { bins } = draft.household;
  const calendars = binCalendars(draft);
  const rows = rowsOf(saved.household.bins, bins);
  const days = daysAhead(bins);
  const add = () => {
    const id = newId('bin');
    settings.change((tree) => setAt(tree, `${BINS}/${id}`, newBin(id)));
    goToSetting(`${BINS}/${id}/name`, settings.get().draft);
  };
  return (
    <Card title={t.title} help={t.help}>
      {!calendars.length && !rows.length && <p className="pb-3 text-soft">{t.none}</p>}
      {days.length > 0 && <Ahead days={days} hasCalendar={calendars.length > 0} />}
      <List label={t.title}>
        {calendars.map((id) => <Row key={id} lead={<IconTile icon={CalendarDays} />} title={names[id] || people.settings.calendar} sub={t.fromCalendar} to={`people/${id}`} />)}
        {rows.map(({ id, value, isRemoved }) => (isRemoved
          ? <Removed key={id} id={id} path={`${BINS}${pathTo(id)}`} name={value.name || people.noName} />
          : <Bin key={id} id={id} />))}
      </List>
      <div className="flex flex-wrap gap-2.5 pt-3">
        <Button icon={Pencil} onClick={add}>{t.byHand}</Button>
        <Button icon={Link} onClick={onAddCalendar}>{t.addLink}</Button>
      </div>
    </Card>
  );
};
