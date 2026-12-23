/* eslint-disable no-restricted-syntax, react/jsx-no-literals -- words from before the new admin */
import { useState } from 'react';
import { Field } from '../../ui/Field';
import { BUTTON_CLASS, PRIMARY_BUTTON_CLASS, QUIET_BUTTON_CLASS } from '../../ui/styles';
import { Outcome } from './Outcome';
import { PlacePicker } from '../../ui/PlaceField';
import { KindField, MoreFields, OldText, OwnWordsField, RemindField, ScopeField, WhoField } from './RuleFields';
import { entryMatch, isHitBy, ruleFor, saysSomething, seriesMatch, wordsMatch, wordsOfTitle } from './rules';
import { Sheet } from '../../ui/Sheet';
import { dayText, matchText, repeatText, ruleText, whenText } from './texts';
import { useRun } from '../../ui/useRun';

const KINDS = {
  question: { title: 'Who is this about?', isShort: true },
  trip: { title: 'Is this a trip away from home?' },
  wrong: { title: 'What is wrong here?', place: 'Where is it really?' },
  edit: { title: 'Change this rule' },
  add: { title: 'Add a rule' },
};
const isMoreSet = ({ pin, early, mode, outdoor } = {}) => [pin, early, mode, outdoor].some((value) => value !== undefined);

// Everything that the family can say about an entry. Questions, "This is wrong" and the list of rules open this sheet.
//   about     { kind: one of KINDS, event?, shown?: the line on the mirror, rule?: the one to change, scope? }
//   onSave    (match, changes, rule to change?) -> Promise of an outcome
//   onDelete  (rule) -> Promise of an outcome
export const RuleSheet = ({ about, family, rules, events, onSave, onDelete, onClose }) => {
  const { kind, rule, shown } = about;
  const { title, isShort = false, place: placeLabel = 'Where is it?' } = KINDS[kind];
  const event = about.event ?? (rule && rule.match.scope !== 'words' ? events.find((each) => isHitBy(rule.match, each)) : null);
  const [scope, setScope] = useState(rule?.match.scope ?? about.scope ?? (event ? (event.isRecurring ? 'series' : 'entry') : 'words'));
  const [words, setWords] = useState(rule?.match.words?.join(', ') ?? wordsOfTitle((event ?? rule?.match)?.title ?? ''));
  const [changes, setChanges] = useState({}); // what was chosen here, undefined = taken away
  const [openPlace, setOpenPlace] = useState({}); // which field -> what was typed there without choosing a place
  const { busy, problem, outcome, run, setProblem } = useRun();

  // A rule keeps its own match as long as nobody chooses another one.
  const isOwnScope = scope !== 'words' && scope === rule?.match.scope;
  const match = isOwnScope ? rule.match : { entry: entryMatch, series: seriesMatch, words: () => wordsMatch(words) }[scope](event);
  // There is one rule for the same entries: what it says already is shown here, and it is the one that is saved.
  const known = rule ?? ruleFor(rules, match);
  const values = { ...known, ...changes };
  const touch = (step) => (...args) => { setProblem(''); step(...args); };
  const change = touch((more) => setChanges((current) => ({ ...current, ...more })));

  const typePlace = (field) => touch((text) => setOpenPlace((current) => ({ ...current, [field]: text })));

  const save = () => {
    const typed = Object.values(openPlace).find(Boolean);
    if (scope === 'words' && !match.words.length) setProblem('Write the words that stand in the title of the entries.');
    else if (typed) setProblem(`You typed "${typed}", but no place is chosen yet. ${family.canSearch ? 'Choose one with "Search"' : 'Press the button below the field'}, or empty the field.`);
    else if (!saysSomething(values) && changes.note) setProblem('Press "Read" under your own words, or choose what the mirror should do.');
    else if (!saysSomething(values)) setProblem('Choose first what the mirror should do, for example a person.');
    else run('save', () => onSave(match, kind === 'add' ? { ...changes, origin: 'manual' } : changes, rule));
  };

  if (outcome) {
    return (
      <Sheet title={title} onClose={onClose}>
        <Outcome outcome={outcome} accent={family.accent} onUndone={onClose} onDone={onClose} />
      </Sheet>
    );
  }

  const scopes = [
    ...(event || rule?.match.scope === 'entry' ? [['entry', `Only this one, ${dayText((event ?? rule.match).start)}`]] : []),
    ...(event?.isRecurring || rule?.match.scope === 'series' ? [['series', 'The whole series']] : []),
    ['words', 'Every entry with these words in the title'],
  ];

  return (
    <Sheet
      title={title}
      isBusy={busy !== ''}
      onClose={onClose}
      footer={(
        <>
          {problem && <p role="alert" className="w-full text-sm text-amber-300">{problem}</p>}
          {rule && (
            <button type="button" onClick={() => run('delete', () => onDelete(rule))} disabled={busy !== ''} className={`mr-auto ${QUIET_BUTTON_CLASS}`}>
              {busy === 'delete' ? 'Deleting…' : 'Delete this rule'}
            </button>
          )}
          <button type="button" onClick={onClose} disabled={busy !== ''} className={BUTTON_CLASS}>Cancel</button>
          <button type="button" onClick={save} disabled={busy !== ''} className={PRIMARY_BUTTON_CLASS}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
        </>
      )}
    >
      {event && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-sm">
          <div className="font-semibold text-white">{event.title}</div>
          <div className="mt-1 text-slate-400">{[whenText(event), `calendar ${event.calendarSummary}`, repeatText(event)].filter(Boolean).join(' · ')}</div>
          {shown && <div className="mt-2 text-slate-300">On the mirror: {shown}</div>}
        </div>
      )}
      {rule && !event && scope !== 'words' && <p className="break-words text-sm font-semibold text-white">{matchText(rule.match)}</p>}
      {known && !rule && <p className="text-sm text-slate-300">There is a rule for this already, and you change it here. {ruleText(known, family)}</p>}

      {values.oldText && <OldText text={values.oldText} change={change} />}

      {(kind === 'trip' || values.journey) && (
        <PlacePicker
          label="Where does the trip go?"
          help="The town. The mirror then says who is away, and when they are back."
          value={values.journey ? values.journey.to : ''}
          canSearch={family.canSearch}
          onPick={(hit) => change({ journey: { to: hit.typed ?? hit.name, zone: hit.timezone ?? '' } })}
          onClear={() => change({ journey: undefined })}
          onText={typePlace('trip')}
        />
      )}
      <WhoField label={kind === 'add' || kind === 'edit' ? 'Who are the entries about?' : 'Who is it about?'} values={values} change={change} members={family.members} canSkip={kind === 'question' || kind === 'trip'} />
      <KindField values={values} change={change} isShort={isShort} />
      <ScopeField scopes={scopes} scope={scope} onScope={touch(setScope)} words={words} onWords={touch(setWords)} match={match} events={events} />
      <PlacePicker
        label={placeLabel}
        help="With the street and the house number the mirror can say when to leave."
        value={family.savedPlaces.find(({ id }) => id === values.placeId)?.name || values.place || ''}
        savedPlaces={family.savedPlaces}
        canSearch={family.canSearch}
        onPickSaved={({ id }) => change({ placeId: id, place: undefined })}
        onPick={(hit) => change({ placeId: undefined, place: hit.typed ?? hit.address })}
        onClear={() => change({ placeId: undefined, place: undefined })}
        onText={typePlace('place')}
      />
      <Field label="Things to take along">
        {(control) => (
          <input {...control} type="text" autoComplete="off" placeholder="swimsuit, towel" value={values.bring || ''} onChange={(input) => change({ bring: input.target.value || undefined })} />
        )}
      </Field>
      <RemindField value={values.remind} change={change} />
      <OwnWordsField values={values} change={change} eventId={event?.id} family={family} />
      <MoreFields values={values} change={change} isOpen={isMoreSet(known)} />
    </Sheet>
  );
};
