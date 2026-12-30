import { useEffect, useId, useState } from 'react';
import { QrCode, Smartphone } from 'lucide-react';
import { CodeField, OtherProblem } from '../../app/CodeField.jsx';
import { invitePhone, letPhoneIn, loadOutside, outside, turnPhoneAway } from '../../app/outside.js';
import { useHasPin } from '../../app/pin.js';
import { problemOf } from '../../app/problem.js';
import { useStore } from '../../settings/createStore.js';
import { useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { Avatar } from '../../ui/Lead.jsx';
import { More } from '../../ui/List.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { ActionProblem } from '../../ui/Panel.jsx';
import { Sheet } from '../../ui/Sheet.jsx';
import { ChoiceField, TextField } from '../../ui/fields.jsx';
import { signatureOf } from '../home/noteWords.js';
import { Code, CopyField } from './Code.jsx';

const LOOK_AGAIN = 1000; // ms, while somebody holds a phone beside this page
const OTHER = '';

// Whose phone it is, and the PIN.
const Who = ({ onLink, onClose }) => {
  const { system: { outside: texts }, shell } = useTexts();
  const { saved: { household: { members } } } = useSettings();
  const hasPin = useHasPin();
  const [person, setPerson] = useState(null); // nobody is chosen yet
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState(null);
  const [missing, setMissing] = useState('');
  const formId = useId();
  const member = members.find(({ id }) => id === person);
  const chosen = members.length ? person : OTHER;

  const show = async (event) => {
    event.preventDefault();
    if (isBusy) return;
    const lacks = (chosen === null && 'person') || (chosen === OTHER && !name.trim() && 'name') || (!code && 'code') || '';
    setMissing(lacks);
    if (lacks) {
      event.currentTarget.querySelector({ person: '[type=radio]', name: '[data-name]', code: '[data-code]' }[lacks]).focus();
      return;
    }
    setIsBusy(true);
    setError(null);
    try {
      onLink(await invitePhone(chosen === OTHER ? { name } : { person }, code));
      announce(texts.scan);
    } catch (problem) {
      setError(problem);
      announce(problemOf(problem, texts.codes));
      setIsBusy(false);
    }
  };
  const changing = (set) => (value) => {
    set(value);
    setMissing('');
    setError(null);
  };
  const about = (member && (signatureOf(member) ? texts.named : texts.notNamed(member.name))) || (chosen === OTHER && members.length ? texts.otherHelp : undefined);
  return (
    <Sheet
      title={texts.add}
      isBusy={isBusy}
      onClose={onClose}
      footer={(
        <>
          <Button kind="quiet" isWaiting={isBusy} onClick={onClose}>{shell.cancel}</Button>
          <Button kind="main" icon={QrCode} type="submit" form={formId} isWaiting={isBusy}>{isBusy ? texts.asking : texts.showCode}</Button>
        </>
      )}
    >
      <form id={formId} onSubmit={show} className="grid grid-cols-1 gap-4">
        {members.length > 0 && (
          <ChoiceField
            asButtons
            label={texts.whose}
            value={person ?? 'none'}
            onChange={changing(setPerson)}
            help={about}
            error={missing === 'person' ? texts.choosePerson : undefined}
            options={[...members.map((each, index) => [each.id, <><Avatar isSmall name={each.name} place={index} />{each.name}</>]), [OTHER, texts.other]]}
          />
        )}
        {chosen === OTHER && <TextField data-name label={texts.name} help={texts.named} value={name} onChange={changing(setName)} maxLength={24} error={missing === 'name' ? shell.codes.missing : undefined} />}
        <CodeField data-code hasPin={hasPin} help={texts.codeHelp} value={code} onChange={changing(setCode)} error={error} />
        {missing === 'code' && <p role="alert" className="text-small font-semibold text-red">{texts.codeMissing}</p>}
        <OtherProblem error={error} words={texts.codes} />
      </form>
    </Sheet>
  );
};

// A phone asks to be let in: from here, or from the card when this page was opened again meanwhile.
export const Compare = ({ pairing: { name, number, device }, onDone, onClose }) => {
  const { system: { outside: texts } } = useTexts();
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState('');
  useEffect(() => { announce(`${texts.wants(name)} ${texts.compare}`); }, [texts, name]);
  const answer = async (say, words) => {
    setIsBusy(true);
    setProblem('');
    try {
      await say();
      announce(words);
      onDone();
    } catch (error) {
      setProblem(problemOf(error, texts.codes));
      setIsBusy(false);
    }
  };
  const refuse = () => answer(turnPhoneAway, texts.isAway);
  return (
    <Sheet
      title={texts.wants(name)}
      isBusy={isBusy}
      onClose={problem ? onClose : refuse}
      footer={(
        <>
          <Button isWaiting={isBusy} onClick={refuse}>{texts.no}</Button>
          <Button kind="main" isWaiting={isBusy} onClick={() => answer(() => letPhoneIn(number), texts.isIn(name))}>{texts.yes}</Button>
        </>
      )}
    >
      <p>{texts.compare}</p>
      <p className="rounded-card border border-line bg-raised py-5 text-center text-[2.4rem] font-extrabold leading-none tabular-nums tracking-wide">{`${number.slice(0, 3)} ${number.slice(3)}`}</p>
      <p className="text-small text-soft">{texts.device(texts.devices[device])} {texts.compareHelp}</p>
      {problem && <ActionProblem text={problem} />}
    </Sheet>
  );
};

// The code, until a phone has used it or its time is over.
const Scan = ({ link, name, isOver, onAgain, onClose }) => {
  const { system: { outside: texts }, shell } = useTexts();
  useEffect(() => { if (isOver) announce(texts.isOver); }, [isOver, texts]);
  const close = () => {
    if (!isOver) turnPhoneAway().catch(() => {}); // else it is over in ten minutes by itself
    onClose();
  };
  return (
    <Sheet title={texts.phoneOf(name)} onClose={close} footer={<><Button kind="quiet" onClick={close}>{shell.cancel}</Button>{isOver && <Button kind="main" icon={QrCode} onClick={onAgain}>{texts.newCode}</Button>}</>}>
      {isOver ? <Notice tone="amber" title={texts.isOver}>{texts.isOverText}</Notice> : (
        <>
          <p>{texts.scan}</p>
          <Code text={link} label={texts.code} />
          <p className="text-center text-small text-soft">{texts.forOne}</p>
          <Notice icon={Smartphone}>{texts.onlyNotes}</Notice>
          <More label={texts.sendLink}>
            <p className="text-small text-soft">{texts.sendLinkHelp}</p>
            <CopyField label={texts.link} value={link} />
          </More>
        </>
      )}
    </Sheet>
  );
};

export const AddOutside = ({ onClose }) => {
  const { pairing } = useStore(outside).answer;
  const [link, setLink] = useState('');
  const [name, setName] = useState('');
  useEffect(() => {
    if (!link) return undefined;
    const timer = setInterval(loadOutside, LOOK_AGAIN);
    return () => clearInterval(timer);
  }, [link]);
  useEffect(() => { if (pairing) setName(pairing.name); }, [pairing]);
  if (!link) return <Who onLink={setLink} onClose={onClose} />;
  if (pairing?.step === 'asking') return <Compare pairing={pairing} onDone={onClose} onClose={onClose} />;
  return <Scan link={link} name={pairing?.name ?? name} isOver={!pairing} onAgain={() => setLink('')} onClose={onClose} />;
};
