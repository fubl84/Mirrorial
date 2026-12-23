/* eslint-disable no-restricted-syntax, react/jsx-no-literals -- words from before the new admin */
import { useState } from 'react';
import { Field } from '../../ui/Field';
import { Tick } from '../../ui/old';
import { BUTTON_CLASS, FIELD_CLASS, HELP_CLASS, LABEL_CLASS, QUIET_BUTTON_CLASS, chipClass } from '../../ui/styles';
import { problemOf, readWords } from './briefApi';
import { answerWho, isHitBy } from './rules';
import { TRAVEL_MODES, effectTexts, listText, nameOf } from './texts';

// The fields of the sheet for one rule.
//   values  what the rule says now
//   change  (fields) -> void, undefined takes a field away

export const WhoField = ({ label, values, change, members, canSkip }) => {
  // Somebody who is not in the household any more has no button here, and goes with the next choice.
  const people = (values.people || []).filter((id) => members.some((member) => member.id === id));
  const toggle = (id) => {
    const next = people.includes(id) ? people.filter((each) => each !== id) : [...people, id];
    change(answerWho({ people: next.length ? next : undefined }));
  };
  return (
    <fieldset>
      <legend className={LABEL_CLASS}>{label}</legend>
      <div className="flex flex-wrap gap-2">
        {members.map((member) => (
          <button key={member.id} type="button" aria-pressed={people.includes(member.id)} onClick={() => toggle(member.id)} className={chipClass(people.includes(member.id))}>
            {nameOf(member)}
          </button>
        ))}
        {[['nobody', 'Nobody'], ['hide', 'Always hide']].map(([field, text]) => (
          <button key={field} type="button" aria-pressed={Boolean(values[field])} onClick={() => change(answerWho({ [field]: values[field] ? undefined : true }))} className={chipClass(values[field])}>
            {text}
          </button>
        ))}
        {(canSkip || values.skip) && (
          <button type="button" aria-pressed={Boolean(values.skip)} onClick={() => change({ skip: values.skip ? undefined : true })} className={chipClass(values.skip)}>Don't ask again</button>
        )}
      </div>
      <p className={HELP_CLASS}>One person or several. "Nobody" is for something that takes nobody's time, like the cleaner. "Always hide" keeps it off the mirror.</p>
    </fieldset>
  );
};

const KINDS = [
  { field: 'tentative', value: true, label: 'Not fixed yet', help: 'The mirror writes "not fixed yet" behind it and does not warn about it.' },
  { field: 'journey', value: false, label: 'Not a journey', help: 'Nobody goes away for it.' },
  { field: 'routine', value: true, label: 'Routine', help: 'It stays silent, like something that happens every week. For words in the title that counts only for entries that repeat.' },
];

//   isShort  only what is often needed, and what is set already
export const KindField = ({ values, change, isShort }) => (
  <fieldset className="space-y-2">
    <legend className={LABEL_CLASS}>What kind of entry is it?</legend>
    {KINDS.filter(({ field, value }) => !isShort || field === 'tentative' || values[field] === value).map(({ field, value, label, help }) => (
      <Tick key={field} label={label} help={help} checked={values[field] === value} onChange={(isOn) => change({ [field]: isOn ? value : undefined })} />
    ))}
  </fieldset>
);

const NAMED_TITLES = 4;
const hitText = (titles, count) => {
  if (!count) return 'Fits no entry in the calendars at the moment.';
  const named = titles.length > NAMED_TITLES ? `${titles.slice(0, NAMED_TITLES).join(', ')} and others` : listText(titles);
  return `Fits ${count === 1 ? 'one entry' : `${count} entries`} in the calendars now: ${named}.`;
};

//   scopes  [[id, label]]
export const ScopeField = ({ scopes, scope, onScope, words, onWords, match, events }) => {
  const hits = scope === 'words' && match.words.length ? events.filter((event) => isHitBy(match, event)) : [];
  return (
    <fieldset>
      <legend className={LABEL_CLASS}>What does it count for?</legend>
      {scopes.map(([id, label]) => (
        <label key={id} className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-white">
          <input type="radio" name="scope" checked={scope === id} onChange={() => onScope(id)} className="h-5 w-5 accent-[#ff8bbf]" />
          {label}
        </label>
      ))}
      {scope === 'words' && (
        <div className="mt-2">
          <input type="text" aria-label="Words in the title" autoComplete="off" value={words} onChange={(event) => onWords(event.target.value)} className={FIELD_CLASS} />
          <p className={HELP_CLASS} role="status">
            {match.words.length > 0 && hitText([...new Set(hits.map(({ title }) => title))], hits.length)}
          </p>
          <p className={HELP_CLASS}>Only whole words count. With commas you can write several, and one of them is enough.</p>
        </div>
      )}
    </fieldset>
  );
};

const MAX_REMIND = 50; // as in backend/src/config/entryRule.js

export const RemindField = ({ value = '', change }) => (
  <Field label="Your sentence on the mirror" help={`The mirror shows it word for word on the line of the entry, every time. For things to pack use the field above. ${value.length} of ${MAX_REMIND} characters.`}>
    {(control) => (
      <input {...control} type="text" autoComplete="off" maxLength={MAX_REMIND} placeholder="Remember to book the taxi!" value={value} onChange={(event) => change({ remind: event.target.value || undefined })} />
    )}
  </Field>
);

export const OldText = ({ text, change }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-sm">
    <div className={LABEL_CLASS}>Text from the earlier version</div>
    <p className="whitespace-pre-line break-words text-slate-200">{text}</p>
    <p className={HELP_CLASS}>It was written for the AI of the earlier version. The mirror neither shows nor follows it. Choose below what you still need, then you can remove it.</p>
    <button type="button" onClick={() => change({ oldText: undefined })} className={`-ml-3 mt-1 ${QUIET_BUTTON_CLASS}`}>Remove this text</button>
  </div>
);

export const OwnWordsField = ({ values, change, eventId, family }) => {
  const [reading, setReading] = useState(false);
  const [result, setResult] = useState({ text: '', isGood: true });

  const read = async () => {
    setReading(true);
    try {
      const { people, placeId, nobody, hide } = await readWords(values.note.trim(), eventId);
      const found = {
        ...(people.length > 0 && answerWho({ people })),
        ...(nobody && answerWho({ nobody })),
        ...(hide && answerWho({ hide })),
        ...(placeId && { placeId, place: undefined }),
      };
      change(found);
      const texts = effectTexts(found, family);
      setResult(texts.length
        ? { text: `Understood: ${listText(texts)}. Check it, then save.`, isGood: true }
        : { text: 'No name and no saved place found in it. Choose below what the mirror should do. Your words stay with the rule as a note.', isGood: false });
    } catch (error) {
      setResult({ text: problemOf(error), isGood: false });
    } finally {
      setReading(false);
    }
  };

  return (
    <div>
      <Field label="In your own words" help={`For example "${family.members[0] ? nameOf(family.members[0]) : 'Lena'} goes, at the music school". The mirror looks for names and saved places in it.`}>
        {(control) => (
          <textarea
            {...control}
            rows={2}
            value={values.note || ''}
            onChange={(event) => {
              setResult({ text: '', isGood: true });
              change({ note: event.target.value || undefined });
            }}
          />
        )}
      </Field>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" onClick={read} disabled={reading || !values.note?.trim()} className={BUTTON_CLASS}>{reading ? 'Reading…' : 'Read'}</button>
        <p role="status" className={`min-w-0 flex-1 text-sm ${result.isGood ? 'text-emerald-200' : 'text-amber-300'}`}>{result.text}</p>
      </div>
    </div>
  );
};

export const MoreFields = ({ values, change, isOpen }) => (
  <details open={isOpen} className="rounded-xl border border-slate-800 p-4">
    <summary className="cursor-pointer text-sm font-semibold text-white">More</summary>
    <div className="mt-4 space-y-4">
      <Tick label="Always show it" help="Also when it is routine or plain work." checked={values.pin === true} onChange={(isOn) => change({ pin: isOn ? true : undefined })} />
      <Tick label="It takes place outside" help="The mirror then warns when it rains during it, and not only on the way." checked={values.outdoor === true} onChange={(isOn) => change({ outdoor: isOn ? true : undefined })} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Be there early, in minutes">
          {(control) => (
            <input {...control} type="number" min="0" max="480" value={values.early ?? ''} onChange={(event) => change({ early: event.target.value === '' ? undefined : Number(event.target.value) })} />
          )}
        </Field>
        <Field label="How do you get there?">
          {(control) => (
            <select {...control} value={values.mode || ''} onChange={(event) => change({ mode: event.target.value || undefined })}>
              <option value="">As usual</option>
              {Object.entries(TRAVEL_MODES).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
            </select>
          )}
        </Field>
      </div>
    </div>
  </details>
);
