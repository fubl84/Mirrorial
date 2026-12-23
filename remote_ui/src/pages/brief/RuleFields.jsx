import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { Field } from '../../ui/Field.jsx';
import { ChoiceField, SelectField, SwitchField, TextField } from '../../ui/fields.jsx';
import { More } from '../../ui/List.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { PeopleField } from '../../ui/PeopleField.jsx';
import { useRun } from '../../ui/useRun.js';
import { readWords } from './briefApi.js';
import { answerWho, isEarlyFine, isHitBy } from './rules.js';
import { useBrief } from './useBrief.js';

// The fields of the sheet for one rule.
//   values  what the rule says now
//   change  (fields) -> void, undefined takes a field away

export const WhoField = ({ values, change }) => {
  const { brief: { sheet: t } } = useTexts();
  const { family: { members } } = useBrief();
  const other = (values.nobody && 'nobody') || (values.hide && 'hide') || '';
  // Somebody who is not in the family any more has no button here, and goes with the next choice.
  const people = (values.people ?? []).filter((id) => members.some((member) => member.id === id));
  const choose = (next) => {
    if (next.people.length) return change(answerWho({ people: next.people }));
    return change(answerWho(next.other && next.other !== other ? { [next.other]: true } : {}));
  };
  return <PeopleField label={t.who} help={t.whoHelp} people={members} others={[['nobody', t.nobody], ['hide', t.hide]]} value={{ people, other }} onChange={choose} />;
};

const NAMED_TITLES = 3;
const fitsText = (t, format, hits) => {
  if (!hits.length) return t.fitsNone;
  const titles = [...new Set(hits.map(({ title }) => title))];
  return t.fits(hits.length, titles.length > NAMED_TITLES ? `${titles.slice(0, NAMED_TITLES).join(', ')} ${t.andOthers}` : format.list(titles));
};

//   scopes  [[id, text]]
export const ScopeField = ({ scopes, scope, onScope, words, onWords, match }) => {
  const { brief: { sheet: t }, format } = useTexts();
  const { events } = useBrief();
  const fits = scope === 'words' && match.words.length ? fitsText(t, format, events.filter((event) => isHitBy(match, event))) : '';
  return (
    <>
      {scopes.length > 1 && <ChoiceField asButtons label={t.scope} value={scope} options={scopes} onChange={onScope} />}
      {scope === 'words' && <TextField label={t.words} help={`${fits} ${t.wordsHelp}`} value={words} onChange={onWords} />}
    </>
  );
};

const OwnWords = ({ values, change, eventId }) => {
  const { brief: { sheet: t } } = useTexts();
  const { family: { members }, words } = useBrief();
  const { busy, problem, outcome: said, run, close } = useRun();
  const read = () => run('read', async () => {
    const { people, placeId, nobody, hide } = await readWords(values.note.trim(), eventId);
    const found = {
      ...(people.length > 0 && answerWho({ people })),
      ...(nobody && answerWho({ nobody })),
      ...(hide && answerWho({ hide })),
      ...(placeId && { placeId, place: undefined }),
    };
    change(found);
    const effects = words.effects(found);
    return effects ? t.understood(effects) : t.notUnderstood;
  });
  return (
    <div>
      <Field label={t.note} help={t.noteHelp(members[0]?.name ?? 'Lena')} value={values.note ?? ''} onChange={(note) => { close(); change({ note: note || undefined }); }}>
        {(control, field) => <textarea {...control} rows={2} value={field.value} onChange={(event) => field.set(event.target.value)} />}
      </Field>
      <Button className="mt-2" isWaiting={busy !== '' || !values.note?.trim()} onClick={read}>{busy ? t.isReading : t.read}</Button>
      <p role="status" className="mt-2 text-small font-semibold empty:hidden">{problem || said}</p>
    </div>
  );
};

// What is seldom needed stands behind "More". What the rule says already is in view.
//   known  what the rule says without the changes of this sheet
export const RareFields = ({ values, change, known, eventId }) => {
  const { brief: { sheet: t, choices } } = useTexts();
  const turn = (field, value) => <SwitchField key={field} label={t[field]} help={t[`${field}Help`]} value={values[field] === value} onChange={(isOn) => change({ [field]: isOn ? value : undefined })} />;
  const fields = {
    tentative: turn('tentative', true),
    journey: <SwitchField key="journey" label={t.noJourney} help={t.noJourneyHelp} value={values.journey === false} onChange={(isOn) => change({ journey: isOn ? false : undefined })} />,
    routine: turn('routine', true),
    pin: turn('pin', true),
    outdoor: turn('outdoor', true),
    skip: turn('skip', true),
    early: (
      <TextField key="early" label={t.early} error={isEarlyFine(values.early) ? undefined : t.earlyWrong} inputMode="numeric" value={values.early ?? ''}
        onChange={(text) => change({ early: text.trim() === '' ? undefined : (/^\d+$/.test(text.trim()) ? Number(text) : text) })} />
    ),
    mode: <SelectField key="mode" label={t.travelBy} options={[['', t.asUsual], ...Object.entries(choices.travelBy)]} value={values.mode ?? ''} onChange={(mode) => change({ mode: mode || undefined })} />,
    note: <OwnWords key="note" {...{ values, change, eventId }} />,
  };
  const isKnown = (field) => (field === 'journey' ? known.journey === false : known[field] !== undefined);
  return (
    <>
      {Object.keys(fields).filter(isKnown).map((field) => fields[field])}
      <More>{Object.keys(fields).filter((field) => !isKnown(field)).map((field) => fields[field])}</More>
    </>
  );
};

export const OldText = ({ text, change }) => {
  const { brief: { sheet: t } } = useTexts();
  return (
    <Notice title={t.oldText} action={<Button onClick={() => change({ oldText: undefined })}>{t.removeText}</Button>}>
      <p className="mb-1.5 whitespace-pre-line text-ink">{text}</p>
      {t.oldTextHelp}
    </Notice>
  );
};
