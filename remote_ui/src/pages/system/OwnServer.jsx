import { useId, useState } from 'react';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { TextField } from '../../ui/fields.jsx';
import { CopyText } from './Code.jsx';
import { AS_TYPED, serverNameIn, setupCommandFor } from './serverName.js';
import { useServerAddress } from './useServerAddress.jsx';

const Step = ({ number, title, children }) => (
  <li className="flex gap-3">
    <span aria-hidden className="mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-raised text-small font-bold">{number}</span>
    <div className="grid min-w-0 flex-1 grid-cols-1 gap-3">
      <h3 className="font-semibold leading-snug"><span className="sr-only">{`${number}. `}</span>{title}</h3>
      {children}
    </div>
  </li>
);

const Command = () => {
  const { system: { outside: { own: texts } } } = useTexts();
  const [typed, setTyped] = useState('');
  const [hasLeft, setHasLeft] = useState(false); // the field, so nobody is told about half a name
  const name = serverNameIn(typed);
  return (
    <>
      <TextField
        {...AS_TYPED}
        label={texts.name}
        help={name ? undefined : texts.nameHelp}
        error={hasLeft && typed.trim() && !name ? texts.noName : undefined}
        value={typed}
        onChange={(next) => {
          setTyped(next);
          setHasLeft(false);
        }}
        onBlur={() => setHasLeft(true)}
        placeholder={texts.nameExample}
      />
      {name && <CopyText key={name} label={texts.command} help={texts.commandHelp} text={setupCommandFor(name)} />}
    </>
  );
};

// How somebody comes to a server. The step after these is to enter its address.
export const OwnServerSteps = ({ children }) => {
  const { system: { outside: { own: texts } } } = useTexts();
  return (
    <ol role="list" className="grid grid-cols-1 gap-5">
      <Step number={1} title={texts.rent}><p className="text-small text-soft">{texts.rentText}</p></Step>
      <Step number={2} title={texts.setUp}><Command /></Step>
      {children && <Step number={3} title={texts.enter}>{children}</Step>}
    </ol>
  );
};

// Nobody has named a server yet. Whoever has an address already goes on at the last step.
export const FirstServer = ({ onTaken }) => {
  const { system: { outside: texts } } = useTexts();
  const { isBusy, submit, field } = useServerAddress({ needsWord: true, help: texts.own.enterHelp, onTaken });
  const formId = useId();
  const goToAddress = () => {
    const input = document.getElementById(formId).querySelector('input');
    input.focus({ preventScroll: true });
    input.scrollIntoView({ block: 'center' });
  };
  return (
    <div className="grid grid-cols-1 gap-5 pt-1">
      <p>{texts.own.need}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="font-semibold">{texts.own.hasOne}</p>
        <Button onClick={goToAddress}>{texts.own.goOn}</Button>
      </div>
      <OwnServerSteps>
        <form id={formId} onSubmit={submit} className="grid grid-cols-1 gap-3">
          {field}
          <Button kind="main" type="submit" isWaiting={isBusy} className="justify-self-start">{texts.switchOn}</Button>
        </form>
      </OwnServerSteps>
    </div>
  );
};
