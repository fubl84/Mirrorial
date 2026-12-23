/* eslint-disable no-restricted-syntax, react/jsx-no-literals -- words from before the new admin */
import { Trash2 } from 'lucide-react';
import { nameOf } from '../brief/texts';
import { Field } from '../../ui/Field';
import { Tick, WordsField } from '../../ui/old';
import { QUIET_BUTTON_CLASS } from '../../ui/styles';

const USUAL_WAYS = [['auto', 'Like the family'], ['car', 'By car'], ['train', 'By bus and train'], ['bike', 'By bike'], ['walk', 'On foot']];
const PLACES = [['work', 'Work'], ['school', 'School']];

const nicknamesHelp = ({ name, nickname }) => {
  const [first, ...others] = nickname.split(',').map((each) => each.trim()).filter(Boolean);
  if (!first) return `Optional. With commas you can write several. The mirror understands all of them in a title and prints the first one. Now it prints ${name.trim() ? `"${nameOf({ name })}"` : 'the first name'}.`;
  return `The mirror prints "${first}"${others.length ? ` and also understands ${others.map((each) => `"${each}"`).join(', ')}` : ''}. With commas you can write several.`;
};

const emailsHelp = (emails) => {
  const wrong = emails.filter((email) => !/^\S+@\S+\.\S+$/.test(email));
  return wrong.length
    ? <span className="text-amber-300">This is no e-mail address yet: {wrong.join(', ')}</span>
    : 'An entry to which one of these addresses is invited is about this person. With commas you can write several.';
};

//   calendars       names of the calendars that belong to this person
//   onChange        (step) -> void, step changes a copy of the member
//   onOpenCalendars () -> void
export const HouseholdMember = ({ member, calendars, onChange, onRemove, onOpenCalendars }) => {
  const set = (field) => (event) => onChange((draft) => { draft[field] = event.target.value; });
  const title = member.name.trim() || 'New person';
  return (
    <section id={`member-${member.id}`} tabIndex={-1} aria-label={title} className="space-y-5 rounded-2xl border border-slate-800 bg-slate-950/70 p-4 outline-none focus:ring-2 focus:ring-[#ff8bbf] sm:p-5">
      <div className="flex items-center justify-between gap-4">
        <h3 className="font-semibold text-white">{title}</h3>
        <button type="button" onClick={onRemove} aria-label={`Remove ${title}`} className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 outline-none transition-colors hover:text-red-400 focus-visible:ring-2 focus-visible:ring-[#ff8bbf]">
          <Trash2 size={18} aria-hidden />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Name">
          {(control) => <input {...control} type="text" autoComplete="off" value={member.name} onChange={set('name')} />}
        </Field>
        <Field label="Nicknames" help={nicknamesHelp(member)}>
          {(control) => <input {...control} type="text" autoComplete="off" value={member.nickname} onChange={set('nickname')} />}
        </Field>
        <WordsField
          label="Words that mean this person"
          help="An entry in a shared calendar with one of these words in its title is about this person, for example Physio or 3b. With commas you can write several."
          words={member.tags}
          onChange={(tags) => onChange((draft) => { draft.tags = tags; })}
        />
        <WordsField
          label="E-mail addresses"
          help={emailsHelp(member.emails)}
          words={member.emails}
          inputMode="email"
          onChange={(emails) => onChange((draft) => { draft.emails = emails; })}
        />
        <Field label="Usual way to travel">
          {(control) => (
            <select {...control} value={member.commute.mode} onChange={(event) => onChange((draft) => { draft.commute.mode = event.target.value; })}>
              {USUAL_WAYS.map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
            </select>
          )}
        </Field>
        <Field label="Birthday" help="The mirror also sees from it who is a child.">
          {(control) => <input {...control} type="date" value={member.birthdate} onChange={set('birthdate')} />}
        </Field>
        <Tick
          label="Show on the mirror"
          help="Without it the mirror never names this person."
          checked={member.shareInBrief}
          onChange={(isShown) => onChange((draft) => { draft.shareInBrief = isShown; })}
        />
        <Tick
          label="The age may be shown"
          help="With the birthday picture on the mirror."
          checked={member.allowAgeReveal}
          onChange={(isShown) => onChange((draft) => { draft.allowAgeReveal = isShown; })}
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-3 text-sm text-slate-300">
        <span>{calendars.length ? `Calendars of ${nameOf(member)}: ${calendars.join(', ')}.` : 'No calendar belongs to this person yet.'}</span>
        <button type="button" onClick={onOpenCalendars} className={`-mx-3 ${QUIET_BUTTON_CLASS}`}>Choose calendars</button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {PLACES.map(([type, kind]) => {
          const place = member.places[type];
          const setPlace = (field) => (event) => onChange((draft) => { draft.places[type][field] = event.target.value; });
          return (
            <fieldset key={type} className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <legend className="sr-only">{kind} of {title}</legend>
              <div className="font-semibold text-white" aria-hidden>{kind}</div>
              <Field label="Name of the place">
                {(control) => <input {...control} type="text" autoComplete="off" value={place.label} onChange={setPlace('label')} />}
              </Field>
              <Field label="Address" help={place.location?.label ? `Found: ${place.location.label}` : 'It is looked up when you save.'}>
                {(control) => <textarea {...control} rows={2} value={place.address} onChange={setPlace('address')} />}
              </Field>
            </fieldset>
          );
        })}
      </div>
    </section>
  );
};
