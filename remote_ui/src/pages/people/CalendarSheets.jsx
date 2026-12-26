import { useId, useState } from 'react';
import { api } from '../../app/api.js';
import { problemOf } from '../../app/problem.js';
import { settings, useSettings } from '../../settings/index.js';
import { newId } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { FieldPair } from '../../ui/Card.jsx';
import { PeopleField } from '../../ui/PeopleField.jsx';
import { SecretInput } from '../../ui/SecretInput.jsx';
import { Sheet } from '../../ui/Sheet.jsx';
import { SelectField, TextField } from '../../ui/fields.jsx';
import { secretOf } from './calendarList.js';
import { writeRole } from './calendarRoles.js';
import { freeColor } from './colorNames.js';

// The mirror asks the calendar before it stores anything, and that takes a while.
const PATIENCE = 60_000;
// The server can be down although the link is right.
const CAN_GO_ON = ['auth', 'limit', 'network', 'format', 'not_found'];
const PERSON_GONE = 'person_gone';
const LINK = { type: 'url', inputMode: 'url', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false };

// A sheet for the link of a calendar, with its login.
//   stored     { host, user } of the link that is there, or false
//   words      { send, anyway, failed: (why) -> sentence }
//   isTouched  something else in the sheet was filled in
//   onSend     ({ address, user, value, untested? }) -> Promise of the answer, or null when something is missing
//   note       a sentence under the fields
//   children   more fields, between link and login
const LinkSheet = ({ title, stored = false, words, isTouched = false, onSend, onDone, onClose, note, children }) => {
  const { people: { sheet: t, calendar: { why, testing } }, shell } = useTexts();
  const [link, setLink] = useState({ address: '', user: stored?.user ?? '', value: '' });
  const [hasLogin, setHasLogin] = useState(false);
  const [{ isBusy, error }, setState] = useState({ isBusy: false, error: null });
  const formId = useId();
  const { address, user, value } = link;
  const isTyped = Boolean(address.trim() || value) || user !== (stored?.user ?? '');
  const isReady = stored ? isTyped : Boolean(address.trim());
  const wantsLogin = error?.code === 'auth';
  const isLoginOpen = Boolean(hasLogin || stored?.user);
  const canGoOn = CAN_GO_ON.includes(error?.code);

  const textOf = (problem) => [
    why[problem.code] ? words.failed(why[problem.code]) : problemOf(problem, t.codes),
    problem.code === 'address' && t.linkStarts,
    CAN_GO_ON.includes(problem.code) && problem.code !== 'auth' && t.maybeDown,
  ].filter(Boolean).join(' ');
  const send = async (more = {}) => {
    const asked = !isBusy && isReady && onSend({ address: address.trim(), user: user.trim(), value, ...more });
    if (!asked) return;
    setState({ isBusy: true, error: null });
    try {
      const answer = await asked;
      settings.take(answer);
      onDone(answer);
    } catch (problem) {
      setState({ isBusy: false, error: problem });
      if (problem.code === 'auth') setHasLogin(true);
      announce(textOf(problem));
    }
  };
  const typing = (key) => (text) => {
    setLink((before) => ({ ...before, [key]: text }));
    setState({ isBusy, error: null });
  };
  return (
    <Sheet
      title={title}
      isBusy={isBusy}
      isTouched={isTyped || isTouched}
      onClose={onClose}
      footer={(
        <>
          <Button kind="quiet" isWaiting={isBusy} onClick={onClose} className="max-md:!basis-auto">{shell.cancel}</Button>
          {canGoOn && <Button isWaiting={isBusy} onClick={() => send({ untested: true })} className="max-md:!basis-auto">{words.anyway}</Button>}
          <Button kind="main" type="submit" form={formId} isWaiting={isBusy || !isReady} className="max-md:!basis-auto">{isBusy ? testing : words.send}</Button>
        </>
      )}
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
        className="grid gap-4"
      >
        <TextField label={t.link} help={stored ? t.linkStays(stored.host) : t.linkHelp} value={address} onChange={typing('address')} error={error && !wantsLogin && error.code !== PERSON_GONE ? textOf(error) : undefined} {...LINK} />
        {children}
        {isLoginOpen
          ? (
            <div>
              <FieldPair>
                <TextField label={t.user} value={user} onChange={typing('user')} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus={!stored?.user} />
                <SecretInput label={t.password} value={value} onChange={typing('value')} help={stored?.user && !address.trim() ? t.passwordStays : undefined} />
              </FieldPair>
              {wantsLogin && <p className="mt-1.5 text-small font-semibold text-red">{textOf(error)}</p>}
              <p className="mt-1.5 text-small text-soft">{t.loginHelp}</p>
            </div>
          )
          : (
            <div className="flex flex-wrap items-center rounded-xl bg-raised px-3.5 py-0.5 text-small">
              <p className="text-soft">{t.needsLogin}</p>
              <Button kind="quiet" onClick={() => setHasLogin(true)} className="!px-1.5 !text-small !text-pink">{t.addLogin}</Button>
            </div>
          )}
      </form>
      {note && <p className="text-small text-soft">{note}</p>}
    </Sheet>
  );
};

// The mirror knows only the people who are saved. A new one gets the calendar with the next save.
const giveToNewPeople = ({ id, sections }, { people, other }) => {
  const isKnown = (person) => sections.people.value.household.members.some((member) => member.id === person);
  const { type } = sections.calendars.value.sources.find((source) => source.id === id);
  if (type !== 'ics' || other || people.every(isKnown)) return;
  settings.change((tree) => writeRole(tree, settings.get().saved, { id }, { role: 'person', owners: people }));
};

//   start   { other, kind }, what is chosen already: '#/people/bins' asks for a calendar of bins
//   colors  the ones that the other calendars have on the mirror
export const AddCalendar = ({ start: { other: firstOther = '', kind: firstKind = 'other' }, colors, onClose, onAdded }) => {
  const { people: { sheet: t, settings: labels, choices, calendar, noName } } = useTexts();
  const { saved, draft } = useSettings();
  const [name, setName] = useState('');
  const [whose, setWhose] = useState({ people: [], other: firstOther });
  const [kind, setKind] = useState(firstKind);
  const [whoseError, setWhoseError] = useState('');
  // The same number each time, so that a second try after a lost answer adds nothing twice.
  const [id] = useState(() => newId('calendar'));
  const { members } = draft.household;
  const owners = whose.people.filter((person) => members.some((member) => member.id === person));
  const isAnswered = owners.length > 0 || Boolean(whose.other);

  const send = (link) => {
    setWhoseError(isAnswered ? '' : t.whichPerson);
    if (!isAnswered) {
      announce(t.whichPerson);
      return null;
    }
    const people = owners.filter((person) => saved.household.members.some((member) => member.id === person));
    return api.post('/calendars', {
      ...link,
      id,
      name: name.trim(),
      color: freeColor(colors.filter(Boolean)),
      people,
      role: whose.other || (people.length ? 'person' : null),
      info: whose.other === 'info' ? kind : null,
    }, { patience: PATIENCE }).catch(async (problem) => {
      // The one thing in it that the mirror can refuse is somebody who was removed on another device.
      if (!Array.isArray(problem.body)) throw problem;
      await settings.load();
      setWhoseError(t.codes[PERSON_GONE]);
      throw Object.assign(problem, { code: PERSON_GONE });
    });
  };
  const done = (answer) => {
    giveToNewPeople(answer, { ...whose, people: owners });
    onAdded(id);
    announce(t.isAdded(answer.sections.calendars.value.sources.find((source) => source.id === id).name));
  };
  return (
    <LinkSheet title={t.add} words={{ send: t.testAndAdd, anyway: t.addAnyway, failed: t.notAdded }} isTouched={Boolean(name) || owners.length > 0 || whose.other !== firstOther} onSend={send} onDone={done} onClose={onClose}>
      <PeopleField
        label={labels.owner}
        people={members.map((member) => ({ ...member, name: member.name || noName }))}
        others={['shared', 'info'].map((other) => [other, choices.owner[other]])}
        value={{ ...whose, people: owners }}
        onChange={(next) => {
          setWhose(next);
          setWhoseError('');
        }}
        error={whoseError}
      />
      {whose.other === 'info' && <SelectField label={calendar.kind} options={Object.entries(choices.information)} value={kind} onChange={setKind} />}
      <TextField label={labels.name} placeholder={t.nameHint} maxLength={200} value={name} onChange={setName} />
    </LinkSheet>
  );
};

// Another link or login for a calendar that is there. Whose it is and its colour do not change.
export const ReplaceLink = ({ calendar: { id, name }, onClose, onSaved }) => {
  const { people: { sheet: t } } = useTexts();
  const stored = useSettings().secrets[secretOf(id)] ?? false;
  // What is left empty stays. A new address may be of another server, so the stored password does not go there.
  const send = ({ address, value, ...more }) => api.put(
    `/secrets/${encodeURIComponent(secretOf(id))}`,
    { ...more, ...(address && { address }), ...((address || value) && { value }) },
    { patience: PATIENCE },
  );
  return (
    <LinkSheet
      title={t.replace(name)}
      stored={stored}
      words={{ send: t.testAndSave, anyway: t.saveAnyway, failed: stored ? t.notSaved : t.notStored }}
      note={t.keeps}
      onSend={send}
      onDone={() => {
        onSaved();
        announce(t.isSaved);
      }}
      onClose={onClose}
    />
  );
};
