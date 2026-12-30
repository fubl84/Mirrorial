import { useEffect, useId, useState } from 'react';
import { RefreshCw, Smartphone, Trash2 } from 'lucide-react';
import { chooseServer, loadOutside, makeNewAddress, outside, removePhone, switchOutside } from '../../app/outside.js';
import { problemOf } from '../../app/problem.js';
import { useStore } from '../../settings/createStore.js';
import { useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { AddButton, Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { Avatar } from '../../ui/Lead.jsx';
import { List, More, Row } from '../../ui/List.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { ActionProblem } from '../../ui/Panel.jsx';
import { Sheet } from '../../ui/Sheet.jsx';
import { State } from '../../ui/State.jsx';
import { SwitchField, TextField } from '../../ui/fields.jsx';
import { keepFocus } from '../../ui/focus.js';
import { useRun } from '../../ui/useRun.js';
import { NotesPlace } from '../home/NotesPlace.jsx';
import { isShown } from '../mirror/parts.js';
import { useSide } from '../mirror/useSide.js';
import { AddOutside, Compare } from './AddOutside.jsx';
import { Line, Lines } from './Line.jsx';

const CARD = 'outside';
const LOOK_AGAIN = 4000; // ms

// One thing that cannot be taken back, or not without going to every phone again.
//   ask    { title, text, more, button }
//   onYes  () => Promise
const AskFirst = ({ ask: { title, text, more, button }, icon, onYes, onClose }) => {
  const { system: { outside: texts }, shell } = useTexts();
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const yes = async () => {
    setIsBusy(true);
    setProblem('');
    try {
      await onYes();
      onClose();
    } catch (error) {
      setProblem(problemOf(error, texts.codes));
      setIsBusy(false);
    }
  };
  return (
    <Sheet title={title} isBusy={isBusy} onClose={onClose} footer={<><Button kind="quiet" isWaiting={isBusy} onClick={onClose}>{shell.cancel}</Button><Button kind="danger" icon={icon} isWaiting={isBusy} onClick={yes}>{button}</Button></>}>
      <p>{text}</p>
      {more && <p className="text-soft">{more}</p>}
      {problem && <ActionProblem text={problem} />}
    </Sheet>
  );
};

//   isFirst  there was none before, and somebody wants to switch it on
const ServerSheet = ({ isFirst, hasPhones, onClose }) => {
  const { system: { outside: texts }, shell } = useTexts();
  const [address, setAddress] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const formId = useId();
  const take = async (event) => {
    event.preventDefault();
    if (isBusy) return;
    if (!address.trim()) {
      setProblem(shell.codes.missing);
      event.currentTarget.querySelector('input').focus();
      return;
    }
    setIsBusy(true);
    setProblem('');
    try {
      await chooseServer(address);
      if (isFirst) await switchOutside(true);
      announce(isFirst ? texts.isOnNow : texts.serverTaken);
      onClose();
    } catch (error) {
      setProblem(problemOf(error, texts.codes));
      announce(problemOf(error, texts.codes));
      setIsBusy(false);
    }
  };
  return (
    <Sheet
      title={isFirst ? texts.firstServer : texts.otherServer}
      isBusy={isBusy}
      onClose={onClose}
      footer={<><Button kind="quiet" isWaiting={isBusy} onClick={onClose}>{shell.cancel}</Button><Button kind="main" type="submit" form={formId} isWaiting={isBusy}>{isFirst ? texts.switchOn : texts.take}</Button></>}
    >
      <form id={formId} onSubmit={take} className="grid grid-cols-1 gap-4">
        <TextField
          label={texts.address}
          help={texts.addressHelp}
          error={problem}
          value={address}
          onChange={(next) => {
            setAddress(next);
            setProblem('');
          }}
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder={texts.addressExample}
        />
      </form>
      <Notice title={texts.sees}>{texts.seesText}</Notice>
      {hasPhones && <Notice tone="amber">{texts.otherServerText}</Notice>}
    </Sheet>
  );
};

const Connection = ({ connection: { state, answered } }) => {
  const { system: { outside: texts }, format } = useTexts();
  const when = answered && format.when(answered);
  return <State is={(state === 'works' && 'works') || (state === 'connecting' ? 'off' : 'problem')}><span>{texts.states[state]} {state === 'silent' && when && texts.answered(when)}</span></State>;
};

// Phones that are not in the Wi-Fi can write a note too. What a phone sees of it is in phone/, and the way between is in relay/.
export const Outside = () => {
  const { system: { outside: texts }, format } = useTexts();
  const { answer } = useStore(outside);
  const { saved } = useSettings();
  const side = useSide();
  const [sheet, setSheet] = useState(null); // { is: 'server' | 'add' | 'remove' | 'address' | 'compare', phone }
  const { run, busy, problem } = useRun();
  const isOn = Boolean(answer?.isOn);
  useEffect(() => {
    loadOutside();
    if (!isOn) return undefined;
    const timer = setInterval(() => { if (!document.hidden) loadOutside(); }, LOOK_AGAIN);
    return () => clearInterval(timer);
  }, [isOn]);
  if (!answer) return <Card id={CARD} title={texts.title} help={texts.help} />; // it is the last one, so what comes later moves nothing
  const { relay, phones, most, connection, pairing } = answer;
  const host = relay.replace(/^https?:\/\//, '');
  const close = () => {
    setSheet(null);
    keepFocus(CARD);
  };
  const turn = (next) => {
    if (next && !relay) setSheet({ is: 'server', isFirst: true });
    else if (!busy) run('switch', () => switchOutside(next).then(() => announce(next ? texts.isOnNow : texts.isOffNow)));
  };
  const subOf = ({ device, last, hasMovedOut }) => `${texts.devices[device]}, ${last ? texts.last(format.when(last)) : texts.noneYet}${hasMovedOut ? `. ${texts.movedOut}` : ''}`;
  return (
    <Card id={CARD} title={texts.title} help={texts.help}>
      <Lines>
        <div className="pb-2">
          <SwitchField label={texts.isOn} help={isOn ? undefined : texts.isOnHelp} value={isOn} onChange={turn} />
          {isOn && <Connection connection={connection} />}
          {problem && <div className="mt-2"><ActionProblem text={problem} /></div>}
        </div>
        {isOn && pairing?.step === 'asking' && !sheet && (
          <div className="py-3"><Notice tone="amber" icon={Smartphone} title={texts.wants(pairing.name)} action={<Button onClick={() => setSheet({ is: 'compare' })}>{texts.compareButton}</Button>}>{texts.wantsText}</Notice></div>
        )}
        {isOn && !isShown(saved, side, 'notes') && <div className="py-3"><NotesPlace side={side} /></div>}
        {isOn && (
          <div className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-semibold">{texts.phones}</h3>
              {phones.length < most && <AddButton what={texts.add} onClick={() => setSheet({ is: 'add' })} />}
            </div>
            {phones.length > 0 ? (
              <List label={texts.phones}>
                {phones.map((phone) => (
                  <Row
                    key={phone.id}
                    lead={<Avatar name={phone.name} color={phone.color} />}
                    title={phone.name}
                    sub={subOf(phone)}
                    action={<Button kind="quiet" icon={Trash2} aria-label={texts.removeIt(phone.name, texts.devices[phone.device])} onClick={() => setSheet({ is: 'remove', phone })} className="-mr-2.5"><span className="max-md:hidden">{texts.remove}</span></Button>}
                  />
                ))}
              </List>
            ) : <p className="mt-1 text-small text-soft">{texts.none}</p>}
            {phones.length >= most && <p className="mt-1 text-small text-soft">{texts.isFull(most)}</p>}
          </div>
        )}
        {relay && (
          <div className="py-1.5">
            <More label={texts.server}>
              <Notice title={texts.sees}>{texts.seesText}</Notice>
              <Lines>
                <Line title={texts.serverNow(host)} help={connection.answered ? texts.answered(format.when(connection.answered)) : texts.neverAnswered}><Button onClick={() => setSheet({ is: 'server' })}>{texts.useOther}</Button></Line>
                <Line title={texts.newAddress.title} help={texts.newAddress.help}><Button icon={RefreshCw} onClick={() => setSheet({ is: 'address' })}>{texts.newAddress.make}</Button></Line>
              </Lines>
            </More>
          </div>
        )}
      </Lines>
      {sheet?.is === 'server' && <ServerSheet isFirst={sheet.isFirst} hasPhones={phones.length > 0} onClose={close} />}
      {sheet?.is === 'add' && <AddOutside onClose={close} />}
      {sheet?.is === 'compare' && pairing?.step === 'asking' && <Compare pairing={pairing} onDone={close} onClose={close} />}
      {sheet?.is === 'remove' && (
        <AskFirst ask={texts.removing(sheet.phone.name, texts.devices[sheet.phone.device])} icon={Trash2} onClose={close} onYes={() => removePhone(sheet.phone.id).then(() => announce(texts.isRemoved(sheet.phone.name)))} />
      )}
      {sheet?.is === 'address' && <AskFirst ask={texts.newAddress.ask} icon={RefreshCw} onClose={close} onYes={() => makeNewAddress().then(() => announce(texts.newAddress.done))} />}
    </Card>
  );
};
