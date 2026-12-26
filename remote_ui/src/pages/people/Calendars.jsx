import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, Lock, LockKeyhole, Play, Plus, RefreshCw } from 'lucide-react';
import { api } from '../../app/api.js';
import { problemOf } from '../../app/problem.js';
import { goTo, route } from '../../app/route.js';
import { useStore } from '../../settings/createStore.js';
import { settings, useSettings } from '../../settings/index.js';
import { bringBack, getAt, pathTo, setAt } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { AddButton, Button } from '../../ui/Button.jsx';
import { Card, FieldPair } from '../../ui/Card.jsx';
import { Avatar, Dot } from '../../ui/Lead.jsx';
import { List, More, Row } from '../../ui/List.jsx';
import { Done, Notice } from '../../ui/Notice.jsx';
import { PeopleField } from '../../ui/PeopleField.jsx';
import { SelectField, SwitchField, TextField } from '../../ui/fields.jsx';
import { useLoaded } from '../../ui/useLoaded.js';
import { useRun } from '../../ui/useRun.js';
import { AddCalendar, ReplaceLink } from './CalendarSheets.jsx';
import { ColorSelect } from './ColorSelect.jsx';
import { EmailsField } from './EmailsField.jsx';
import { RemoveThing, Removed } from './Removable.jsx';
import { COLORS, SELECTED, listCalendars, secretOf } from './calendarList.js';
import { readRole, takeBackRole, writeRole } from './calendarRoles.js';

const GOOGLE = 'connections/googleCalendar';
const PATIENCE = 120_000;
const ASK_AGAIN = 2000;

const sourcePath = (id) => pathTo('sources', id);
const colorPath = (id) => `${COLORS}${pathTo(id)}`;
const whyOf = (code, { people: { calendar: { why } } }) => why[code] ?? why.other;

// The calendars as the mirror has read them the last time. Asking for them reads none of them, so while it does that the page
// asks again until it is done.
const askForList = () => api.get('/calendars', { isByItself: true });
const useCalendars = () => {
  const { sections } = useSettings();
  const { data, problem, loading, reload } = useLoaded(askForList, sections.calendars.revision);
  useEffect(() => {
    if (loading || !data?.isReading) return undefined;
    const timer = setTimeout(reload, ASK_AGAIN);
    return () => clearTimeout(timer);
  }, [data, loading, reload]);
  // The settings have no names for them, and a change has to say what it is about.
  useEffect(() => {
    if (data) settings.learnNames(Object.fromEntries(data.calendars.map(({ id, summary }) => [id, summary])));
  }, [data]);
  return { answer: data, problem, reload };
};

// ---- Whose it is ----

const Owner = ({ calendar }) => {
  const { draft } = useSettings();
  const { people: t, format } = useTexts();
  const { role, owners, isOpen } = readRole(draft, calendar);
  // As long as it is not on the mirror, nobody has to say it.
  if (isOpen) return calendar.isOn === false ? null : <span className="text-small font-semibold text-amber">{t.settings.owner}</span>;
  if (role !== 'person') return <span className="text-small md:text-label">{t.choices.owner[role]}</span>;
  const { members } = draft.household;
  const own = members.filter(({ id }) => owners.includes(id));
  return (
    <>
      <span className="flex -space-x-1.5">{own.map((member) => <Avatar key={member.id} name={member.name} place={members.indexOf(member)} isSmall />)}</span>
      <span data-may-cut className="max-w-32 truncate font-semibold text-ink max-md:sr-only 2xl:max-w-48">{format.list(own.map(({ name }) => name || t.noName))}</span>
    </>
  );
};

const useRole = (calendar, ids) => {
  const { saved, draft } = useSettings();
  const role = readRole(draft, calendar);
  return { ...role, write: (next) => settings.change((tree) => writeRole(tree, saved, calendar, { ...role, ...next }, ids)) };
};
const rolePath = (id) => pathTo('household', 'calendarRoles', id);

const Whose = ({ calendar, ids }) => {
  const { draft } = useSettings();
  const { people: t } = useTexts();
  const { role, owners, info, isOpen, write } = useRole(calendar, ids);
  return (
    <>
      <PeopleField
        path={rolePath(calendar.id)}
        help={t.calendar.notInBriefHelp}
        people={draft.household.members.map((member) => ({ ...member, name: member.name || t.noName }))}
        others={Object.entries(t.choices.owner)}
        value={{ people: owners, other: isOpen || role === 'person' ? '' : role }}
        onChange={({ people, other }) => write({ role: other || 'person', owners: people, info: null })}
      />
      {role === 'info' && <SelectField label={t.calendar.kind} options={Object.entries(t.choices.information)} value={info} onChange={(kind) => write({ info: kind })} />}
    </>
  );
};

const WorkSwitches = ({ calendar, ids }) => {
  const { people: t } = useTexts();
  const { role, work, mayLeave, isOpen, write } = useRole(calendar, ids);
  const { saved } = useSettings();
  if (isOpen || !['person', 'shared'].includes(role)) return null;
  const path = rolePath(calendar.id);
  // A calendar that becomes one of work is private until somebody says something else.
  const change = (isWork) => write({ work: isWork, mayLeave: isWork && readRole(saved, calendar).mayLeave });
  return (
    <>
      <SwitchField path={`${path}/work`} help={t.calendar.workHelp} value={work} onChange={change} />
      {work && <SwitchField path={`${path}/mayLeave`} help={t.calendar.workForAiHelp} value={mayLeave} onChange={(isAllowed) => write({ mayLeave: isAllowed })} />}
    </>
  );
};

// ---- A calendar by link, or an account ----

const LinkBox = ({ calendar, onSaved }) => {
  const texts = useTexts();
  const { people: { calendar: t, settings: labels, sheet } } = texts;
  const [isOpen, setIsOpen] = useState(false);
  const [isJustSaved, setIsJustSaved] = useState(false);
  const { id, kind, name, host, user, hasLink, problem, parts } = calendar;
  const Icon = problem ? LockKeyhole : Lock;
  return (
    <div data-setting={`/secrets/${secretOf(id)}`}>
      <p className="mb-1.5 text-label font-semibold">{labels.link}</p>
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border py-2 pl-3.5 pr-2 ${problem ? 'border-amber/50 bg-amber/10' : 'border-green/50 bg-green/5'}`}>
        <Icon size={20} aria-hidden className={problem ? 'text-amber' : 'text-green'} />
        <p className="min-w-0 flex-1 basis-40">
          <span className={`block font-semibold ${problem ? 'text-amber' : ''}`}>{hasLink ? t.linkSaved : t.linkMissing}</span>
          {problem && hasLink && <span className="block text-small text-amber">{whyOf(problem, texts)}</span>}
          {hasLink && <span className="block text-small text-soft">{[kind === 'account' ? t.account(parts.length, host) : t.link(host), user].filter(Boolean).join(', ')}</span>}
        </p>
        <Button aria-label={`${hasLink ? t.replace : t.enter}: ${name}`} onClick={() => { setIsJustSaved(false); setIsOpen(true); }}>{hasLink ? t.replace : t.enter}</Button>
      </div>
      {hasLink && isJustSaved && <Done>{sheet.isSaved}</Done>}
      {isOpen && (
        <ReplaceLink
          calendar={calendar}
          onClose={() => setIsOpen(false)}
          onSaved={() => {
            setIsOpen(false);
            setIsJustSaved(true);
            onSaved();
          }}
        />
      )}
    </div>
  );
};

const TestNow = ({ calendar: { id, name }, onTested }) => {
  const texts = useTexts();
  const { people: { calendar: t }, format } = texts;
  const { busy, outcome, run } = useRun();
  const test = () => run('test', async () => {
    const result = await api.post(`/calendars/${encodeURIComponent(id)}/test`, {}, { patience: PATIENCE })
      .then(({ entries, next }) => ({ isGood: true, text: t.works(entries, next && { title: next.title, time: next.isAllDay ? format.day(next.start) : format.when(next.start) }) }))
      .catch((error) => ({ text: t.why[error.code] ? `${t.why[error.code]}.` : problemOf(error, { no_such_calendar: t.goneThere }) }));
    announce(result.text);
    onTested();
    return result;
  });
  return (
    <>
      <Button icon={Play} aria-label={`${busy ? t.testing : t.test}: ${name}`} isWaiting={Boolean(busy)} onClick={test}>{busy ? t.testing : t.test}</Button>
      {outcome && <p className={`order-last w-full text-small font-semibold ${outcome.isGood ? 'text-green' : 'text-amber'}`}>{outcome.text}</p>}
    </>
  );
};

// What was changed on this page about something that goes away goes with it.
const withoutSource = (tree, saved, { id, parts }) => {
  const asSaved = [id, ...parts.map((part) => part.id)].reduce((next, each) => setAt(takeBackRole(next, saved, each), colorPath(each), getAt(saved, colorPath(each))), tree);
  return setAt(asSaved, sourcePath(id), undefined);
};

const SourceEnd = ({ calendar, reload }) => {
  const { saved } = useSettings();
  return (
    <div className="flex flex-wrap items-center gap-3">
      {calendar.hasLink && <TestNow calendar={calendar} onTested={reload} />}
      <RemoveThing path={sourcePath(calendar.id)} name={calendar.name} onRemove={() => settings.change((tree) => withoutSource(tree, saved, calendar))} />
    </div>
  );
};

// ---- The rows ----

// The name of a calendar that is called elsewhere.
const FixedName = ({ name, from }) => {
  const { people: t } = useTexts();
  return (
    <div>
      <p className="mb-1.5 text-label font-semibold">{t.settings.name}</p>
      <p className="flex min-h-[46px] items-center break-words">{name}</p>
      <p className="mt-1.5 text-small text-soft">{t.calendar.nameFrom(from)}</p>
    </div>
  );
};

const GoogleSwitch = ({ calendar: { id, isOn } }) => {
  const { saved } = useSettings();
  const { people: t } = useTexts();
  const path = `${SELECTED}${pathTo(id)}`;
  const isStored = getAt(saved, path) !== undefined;
  const write = (isNow) => settings.change((tree) => (isNow && isStored ? bringBack(tree, saved, path) : setAt(tree, path, isNow ? id : undefined)));
  return <SwitchField path={path} help={t.calendar.onHelp} value={isOn} onChange={write} />;
};

const IsAdded = ({ name }) => <Done>{useTexts().people.sheet.isAdded(name)}</Done>;

const Calendar = ({ calendar, ids, reload, added }) => {
  const texts = useTexts();
  const { people: { calendar: t } } = texts;
  const { id, kind, name, host, account, color, problem, wasOn } = calendar;
  const sub = { link: t.link(host), google: t.google, part: t.ofAccount(account) }[kind];
  const standard = { link: texts.shell.colors.standard, google: t.asGoogle, part: t.asAccount }[kind];
  const onMirror = { link: <SwitchField path={`${sourcePath(id)}/enabled`} help={t.onHelp} />, google: <GoogleSwitch calendar={calendar} /> }[kind];
  return (
    <Row id={id} lead={<Dot color={color} />} title={name} sub={problem ? whyOf(problem, texts) : sub} isAmber={Boolean(problem)} end={<Owner calendar={calendar} />}>
      {id === added && <IsAdded name={name} />}
      {problem === 'signed_out' && <Notice tone="amber" title={`${t.why.signed_out}.`} action={<Button to={GOOGLE}>{t.connectAgain}</Button>}>{t.googleHelp}</Notice>}
      {problem === 'not_connected' && <Notice tone="amber" action={<Button to={GOOGLE}>{t.connect}</Button>}>{`${t.why.not_connected}.`}</Notice>}
      {/* Whoever opens a calendar that is not shown wants to see it. */}
      {!wasOn && onMirror}
      <Whose calendar={calendar} ids={ids} />
      <FieldPair>
        {kind === 'link' ? <TextField path={`${sourcePath(id)}/name`} /> : <FixedName name={name} from={kind === 'google' ? 'Google' : account} />}
        <ColorSelect path={colorPath(id)} standard={standard} shown={color} />
      </FieldPair>
      {kind === 'link' && <LinkBox calendar={calendar} onSaved={reload} />}
      {wasOn !== false && onMirror}
      <WorkSwitches calendar={calendar} ids={ids} />
      {kind === 'link' && <More label={t.more}><EmailsField path={`${sourcePath(id)}/ownerEmails`} help={t.emailsHelp} /></More>}
      {kind === 'link' && <SourceEnd calendar={calendar} reload={reload} />}
    </Row>
  );
};

// An account with several calendars. Each has an owner and a colour, and the login is one for all.
const Account = ({ calendar, ids, reload, added }) => {
  const texts = useTexts();
  const { people: { calendar: t } } = texts;
  const { id, name, host, color, problem, parts } = calendar;
  return (
    <>
      <Row id={id} lead={<Dot color={color} />} title={name} sub={problem ? whyOf(problem, texts) : t.account(parts.length, host)} isAmber={Boolean(problem)}>
        {id === added && <IsAdded name={name} />}
        <FieldPair>
          <TextField path={`${sourcePath(id)}/name`} />
          <ColorSelect path={colorPath(id)} standard={texts.shell.colors.standard} help={t.ofAll} />
        </FieldPair>
        <LinkBox calendar={calendar} onSaved={reload} />
        <SwitchField path={`${sourcePath(id)}/enabled`} help={t.accountOnHelp} />
        <More label={t.more}><EmailsField path={`${sourcePath(id)}/ownerEmails`} help={t.emailsHelp} /></More>
        <SourceEnd calendar={calendar} reload={reload} />
      </Row>
      {parts.length > 0 && <li><ul aria-label={name} className="divide-y divide-line pl-4 md:pl-8">{parts.map((part) => <Calendar key={part.id} calendar={part} ids={ids} reload={reload} />)}</ul></li>}
    </>
  );
};

const Entry = ({ calendar, ...more }) => {
  if (calendar.isRemoved) return <Removed id={calendar.id} path={sourcePath(calendar.id)} name={calendar.name} />;
  const Kind = calendar.kind === 'account' ? Account : Calendar;
  return <Kind calendar={calendar} {...more} />;
};

// Folded away. A link to a calendar in it opens it.
const NotShown = ({ calendars, ...more }) => {
  const { people: { calendar: t } } = useTexts();
  const { address } = useStore(route);
  const [aimed, setAimed] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  if (aimed !== address) {
    setAimed(address);
    if (calendars.some(({ id }) => address === `people${pathTo(id)}`)) setIsOpen(true);
  }
  return (
    <details open={isOpen} onToggle={(event) => setIsOpen(event.currentTarget.open)} className="group/hidden border-t border-line">
      <summary className="flex min-h-[64px] cursor-pointer list-none items-center justify-between gap-3 rounded-lg font-semibold text-soft hover:text-ink [&::-webkit-details-marker]:hidden">
        {t.notShown(calendars.length)}
        <ChevronDown size={20} aria-hidden className="shrink-0 transition group-open/hidden:rotate-180" />
      </summary>
      <List label={t.notShown(calendars.length)}>{calendars.map((calendar) => <Entry key={calendar.id} calendar={calendar} {...more} />)}</List>
    </details>
  );
};

const LastRead = ({ answer, problem, reload }) => {
  const { people: { calendar: t }, format } = useTexts();
  const { busy, problem: notRead, run } = useRun();
  const isReading = Boolean(busy || answer?.isReading);
  const read = () => run('read', async () => {
    await api.post('/calendars/read', {}, { patience: PATIENCE });
    await reload();
  });
  if (!answer && !problem) return null;
  const last = answer?.lastSyncedAt ? t.lastRead(format.when(answer.lastSyncedAt)) : t.neverRead;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-line pt-2 text-small">
      <p role="status" className={problem || notRead ? 'text-amber' : 'text-soft'}>{problem || notRead || (isReading ? t.reading : last)}</p>
      <Button kind="quiet" icon={RefreshCw} isWaiting={isReading} onClick={read} className="-mr-4">{t.readAgain}</Button>
    </div>
  );
};

//   adding, setAdding  how the sheet for a new one begins (AddCalendar), null = it is closed
export const Calendars = ({ adding, setAdding }) => {
  const { people: { calendar: t, settings: labels } } = useTexts();
  const { saved, draft, secrets, names } = useSettings();
  const { answer, problem, reload } = useCalendars();
  const [added, setAdded] = useState(null); // the last one, so that a person sees that it worked
  const calendars = listCalendars({ saved, draft, secrets, names, answer });
  const ids = calendars.flatMap(({ id, parts }) => [id, ...parts.map((part) => part.id)]);
  const hidden = calendars.filter(({ wasOn }) => !wasOn);
  const hasGoogle = calendars.some(({ kind }) => kind === 'google') || answer?.sources.some(({ id }) => id === 'google');
  const close = useCallback(() => setAdding(null), [setAdding]);
  return (
    <Card title={t.title} action={<AddButton onClick={() => setAdding({})} what={labels.calendar} />}>
      {answer && !calendars.length && <p className="pb-2 text-soft">{t.none}</p>}
      <List label={t.title}>{calendars.filter(({ wasOn }) => wasOn).map((calendar) => <Entry key={calendar.id} {...{ calendar, ids, reload, added }} />)}</List>
      {hidden.length > 0 && <NotShown calendars={hidden} ids={ids} reload={reload} />}
      {answer && !hasGoogle && <div className="border-t border-line py-2"><Button kind="quiet" icon={Plus} to={GOOGLE}>{t.connectGoogle}</Button></div>}
      {(calendars.length > 0 || problem) && <LastRead {...{ answer, problem, reload }} />}
      {adding && (
        <AddCalendar
          start={adding}
          colors={calendars.filter(({ isOn }) => isOn).flatMap(({ color, parts }) => [color, ...parts.map((part) => part.color)])}
          onClose={close}
          onAdded={(id) => {
            close();
            setAdded(id);
            goTo(`people/${id}`);
          }}
        />
      )}
    </Card>
  );
};
