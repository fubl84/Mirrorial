import { useEffect, useState } from 'react';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { SwitchField, TextField } from '../../ui/fields.jsx';
import { ActionProblem } from '../../ui/Panel.jsx';
import { PlacePicker } from '../../ui/PlaceField.jsx';
import { Sheet } from '../../ui/Sheet.jsx';
import { useRun } from '../../ui/useRun.js';
import { Outcome } from './Outcome.jsx';
import { OldText, RareFields, ScopeField, WhoField } from './RuleFields.jsx';
import { MAX_REMIND, entryMatch, isEarlyFine, isHitBy, ruleFor, saysSomething, seriesMatch, wordsMatch, wordsOfTitle } from './rules.js';
import { useBrief } from './useBrief.js';

const NONE = {};

const About = ({ event, shown }) => {
  const { brief: { sheet: t } } = useTexts();
  const { events, words } = useBrief();
  return (
    <div className="rounded-control border border-line bg-card px-4 py-3">
      <p className="font-semibold">{event.title}</p>
      <p className="text-small text-soft">{[words.span(event), event.calendarSummary && t.calendar(event.calendarSummary), words.repeats(event, events)].filter(Boolean).join(', ')}</p>
      {shown && <p className="mt-1.5 text-small text-soft">{t.onMirror(shown)}</p>}
    </div>
  );
};

// What the sheet says about the rule. There is one rule for the same entries: what it says already is shown, and it is the one
// that is saved.
const useRule = ({ event, rule }) => {
  const { rules, words: { onDay } } = useBrief();
  const { brief: { sheet: { scopes: texts } } } = useTexts();
  const [scope, setScope] = useState(rule?.match.scope ?? (event ? (event.isRecurring ? 'series' : 'entry') : 'words'));
  const [words, setWords] = useState(rule?.match.words?.join(', ') ?? wordsOfTitle((event ?? rule?.match)?.title ?? ''));
  const [changes, setChanges] = useState(NONE); // what was chosen here, undefined = taken away
  // A rule keeps its own match as long as nobody chooses another one.
  const isOwnScope = scope !== 'words' && scope === rule?.match.scope;
  const match = isOwnScope ? rule.match : { entry: entryMatch, series: seriesMatch, words: () => wordsMatch(words) }[scope](event);
  const known = rule ?? ruleFor(rules.data ?? [], match) ?? NONE;
  const scopes = [
    ...(event || rule?.match.scope === 'entry' ? [['entry', texts.entry(onDay((event ?? rule.match).start))]] : []),
    ...(event?.isRecurring || rule?.match.scope === 'series' ? [['series', texts.series]] : []),
    ['words', texts.words],
  ];
  const [first] = useState({ scope, words });
  return {
    match, known, values: { ...known, ...changes }, changes, scope: { scopes, scope, onScope: setScope, words, onWords: setWords, match },
    change: (more) => setChanges((current) => ({ ...current, ...more })),
    isTouched: changes !== NONE || scope !== first.scope || words !== first.words,
  };
};

// Everything that the family can say about an entry. Questions, "Something is wrong" and the rules open this sheet.
//   about  { kind: 'who' | 'trip' | 'wrong' | 'edit' | 'add', event?, shown?: the line on the mirror, rule?: the one to change }
export const RuleSheet = ({ about: { kind, event: given, rule, shown } }) => {
  const { brief: { sheet: t } } = useTexts();
  const { family, events, answers, words, closeSheet } = useBrief();
  const event = given ?? (rule && rule.match.scope !== 'words' ? events.find((each) => isHitBy(rule.match, each)) : undefined);
  const { match, known, values, changes, scope, change, isTouched } = useRule({ event, rule });
  const [open, setOpen] = useState({}); // which field -> what was typed there without choosing a place
  const [missing, setMissing] = useState('');
  const { busy, problem, outcome, run } = useRun();
  const typed = Object.values(open).find(Boolean);

  // For an entry the first question is who, and its buttons are no field. A phone would open its keyboard for the one below.
  useEffect(() => { if (given) document.querySelector('dialog[open] h2').focus(); }, [given]);

  const save = () => {
    const isEmpty = !saysSomething(values) && !values.oldText;
    const lacks = (scope.scope === 'words' && !match.words.length && t.needsWords)
      || (typed && t.needsPlace(typed)) || (!isEarlyFine(values.early) && t.earlyWrong)
      || (isEmpty && (changes.note ? t.needsRead : t.needsEffect)) || '';
    setMissing(lacks);
    if (!lacks) run('save', () => answers.save(match, kind === 'add' ? { ...changes, origin: 'manual' } : changes, rule));
  };
  if (outcome) return <Sheet title={t.titles[kind]} onClose={closeSheet}><div tabIndex={-1}><Outcome outcome={outcome} onClose={closeSheet} /></div></Sheet>;

  const isBusy = busy !== '';
  const wrong = missing || (problem && t.notSaved(problem));
  const place = family.savedPlaces.find(({ id }) => id === values.placeId)?.name || values.place || '';
  return (
    <Sheet
      title={t.titles[kind]}
      isBusy={isBusy}
      isTouched={isTouched || Boolean(typed)}
      onClose={closeSheet}
      footer={(
        <>
          {rule && <Button kind="danger" className="md:mr-auto" isWaiting={isBusy} onClick={() => run('delete', () => answers.remove(rule))}>{busy === 'delete' ? t.isDeleting : t.delete}</Button>}
          <Button kind="main" isWaiting={isBusy} onClick={save}>{busy === 'save' ? t.isSaving : t.save}</Button>
        </>
      )}
    >
      {event && <About event={event} shown={shown} />}
      {rule && !event && scope.scope !== 'words' && <p className="font-semibold">{words.titleOf(rule.match)}</p>}
      {known !== NONE && !rule && <p className="text-small text-soft">{t.known} {words.effects(known)}</p>}
      {rule && <SwitchField label={t.inUse} value={values.enabled} onChange={(enabled) => change({ enabled })} />}
      {values.oldText && <OldText text={values.oldText} change={change} />}

      {(kind === 'trip' || values.journey) && (
        <PlacePicker
          label={t.tripTo}
          help={t.tripHelp}
          value={values.journey ? values.journey.to : ''}
          canSearch={family.canSearch}
          onPick={(hit) => change({ journey: { to: hit.typed ?? hit.name, zone: hit.timezone ?? '' } })}
          onClear={() => change({ journey: undefined })}
          onText={(trip) => setOpen((current) => ({ ...current, trip }))}
        />
      )}
      {!event && <ScopeField {...scope} />}
      <WhoField values={values} change={change} />
      <TextField label={t.bring} placeholder={t.bringHint} value={values.bring ?? ''} onChange={(bring) => change({ bring: bring || undefined })} />
      <TextField label={t.remind} placeholder={t.remindHint} help={t.remindHelp((values.remind ?? '').length, MAX_REMIND)} maxLength={MAX_REMIND} value={values.remind ?? ''} onChange={(remind) => change({ remind: remind || undefined })} />
      <PlacePicker
        label={t.place}
        help={t.placeHelp}
        value={place}
        savedPlaces={family.savedPlaces}
        canSearch={family.canSearch}
        onPickSaved={({ id }) => change({ placeId: id, place: undefined })}
        onPick={(hit) => change({ placeId: undefined, place: hit.typed ?? hit.address })}
        onClear={() => change({ placeId: undefined, place: undefined })}
        onText={(spot) => setOpen((current) => ({ ...current, spot }))}
      />
      {event && <ScopeField {...scope} />}
      <RareFields values={values} change={change} known={known} eventId={event?.id} />
      {wrong && <ActionProblem key={wrong} text={wrong} />}
    </Sheet>
  );
};
