/* eslint-disable no-restricted-syntax, react/jsx-no-literals -- words from before the new admin */
import { Plus, Trash2, Users } from 'lucide-react';
import { Field } from '../../ui/Field';
import { WordsField } from '../../ui/old';
import { HouseholdMember } from './HouseholdMember';
import { BUTTON_CLASS } from '../../ui/styles';

const WAYS = [['', 'Not said'], ['car', 'By car'], ['public_transport', 'By bus and train'], ['bike', 'By bike'], ['walk', 'On foot']];

const newMember = () => ({
  id: `member_${Date.now()}`,
  name: '',
  nickname: '',
  birthdate: '',
  emails: [],
  calendarIds: [],
  tags: [],
  shareInBrief: true,
  allowAgeReveal: false,
  commute: { mode: 'auto' },
  places: {
    work: { label: 'Work', address: '', location: null },
    school: { label: 'School', address: '', location: null },
  },
});
const newPlace = () => ({ id: `place_${Date.now()}`, name: '', address: '', category: 'general', indoor: false, tags: [], location: null });

const EMPTY_CLASS = 'rounded-xl border border-dashed border-slate-800 p-6 text-sm text-slate-400';

// Who lives here and where they go. Saved with the other changes of the page.
//   onChange  (step) -> void, step gets a copy of the household and changes it
export const Household = ({ household, calendars, onChange, onOpenCalendars }) => {
  const { home, members, savedPlaces, travelMode } = household;
  const changeOne = (list, id) => (step) => onChange((draft) => step(draft[list].find((each) => each.id === id)));
  const remove = (list, id) => onChange((draft) => { draft[list] = draft[list].filter((each) => each.id !== id); });

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-6 xl:col-span-1">
        <div className="mb-6 flex items-center gap-3">
          <Users size={24} aria-hidden className="text-[#ff8bbf]" />
          <h2 className="text-lg font-semibold text-white">Home</h2>
        </div>
        <div className="space-y-4">
          <Field label="Name of the place">
            {(control) => <input {...control} type="text" autoComplete="off" value={home.label} onChange={(event) => onChange((draft) => { draft.home.label = event.target.value; })} />}
          </Field>
          <Field label="Address" help={home.location?.label ? `Found: ${home.location.label}` : 'It is looked up when you save. Ways and the weather start here.'}>
            {(control) => <textarea {...control} rows={3} value={home.address} onChange={(event) => onChange((draft) => { draft.home.address = event.target.value; })} />}
          </Field>
          <Field label="Usual way to travel" help="Used for the time to leave, unless an entry or a person says something else.">
            {(control) => (
              <select {...control} value={travelMode} onChange={(event) => onChange((draft) => { draft.travelMode = event.target.value; })}>
                {WAYS.map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
              </select>
            )}
          </Field>
          <p className="text-xs text-slate-400">All of this stays on the mirror, in its own private file.</p>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-6 xl:col-span-2">
        <div className="mb-6 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-white">Family</h2>
          <button type="button" onClick={() => onChange((draft) => { draft.members.push(newMember()); })} className={`flex items-center gap-2 ${BUTTON_CLASS}`}>
            <Plus size={18} aria-hidden /> Add a person
          </button>
        </div>
        <div className="space-y-6">
          {members.length === 0 && <div className={EMPTY_CLASS}>Nobody here yet. Add the people of your household, so that the mirror knows who an entry is about.</div>}
          {members.map((member) => (
            <HouseholdMember
              key={member.id}
              member={member}
              calendars={calendars.filter(({ id }) => member.calendarIds.includes(id)).map(({ summary }) => summary)}
              onChange={changeOne('members', member.id)}
              onRemove={() => remove('members', member.id)}
              onOpenCalendars={onOpenCalendars}
            />
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-6 xl:col-span-3">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Saved places</h2>
            <p className="text-sm text-slate-400">Places you go to often. You can choose them when the mirror asks where an entry is.</p>
          </div>
          <button type="button" onClick={() => onChange((draft) => { draft.savedPlaces.push(newPlace()); })} className={`flex shrink-0 items-center gap-2 ${BUTTON_CLASS}`}>
            <Plus size={18} aria-hidden /> Add a place
          </button>
        </div>
        <div className="space-y-4">
          {savedPlaces.length === 0 && <div className={EMPTY_CLASS}>No saved places yet, for example the doctor or the music school.</div>}
          {savedPlaces.map((place) => {
            const change = changeOne('savedPlaces', place.id);
            const title = place.name.trim() || 'New place';
            return (
              <div key={place.id} className="space-y-4 rounded-2xl border border-slate-800 bg-slate-950/70 p-4 sm:p-5">
                <div className="flex items-center justify-between gap-4">
                  <h3 className="font-semibold text-white">{title}</h3>
                  <button type="button" onClick={() => remove('savedPlaces', place.id)} aria-label={`Remove ${title}`} className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 outline-none transition-colors hover:text-red-400 focus-visible:ring-2 focus-visible:ring-[#ff8bbf]">
                    <Trash2 size={18} aria-hidden />
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <Field label="Name">
                    {(control) => <input {...control} type="text" autoComplete="off" value={place.name} onChange={(event) => change((draft) => { draft.name = event.target.value; })} />}
                  </Field>
                  <Field label="Address" help={place.location?.label ? `Found: ${place.location.label}` : 'It is looked up when you save.'}>
                    {(control) => <textarea {...control} rows={2} value={place.address} onChange={(event) => change((draft) => { draft.address = event.target.value; })} />}
                  </Field>
                  <WordsField
                    label="Other names"
                    help="How you call this place when you answer in your own words. With commas you can write several."
                    words={place.tags}
                    onChange={(tags) => change((draft) => { draft.tags = tags; })}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
