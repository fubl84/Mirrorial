import { useEffect, useId, useState } from 'react';
import { Download, TriangleAlert } from 'lucide-react';
import { api } from '../../app/api.js';
import { CodeField, OtherProblem } from '../../app/CodeField.jsx';
import { useHasPin } from '../../app/pin.js';
import { PinOffer } from '../../app/PinSheet.jsx';
import { problemOf } from '../../app/problem.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { Sheet } from '../../ui/Sheet.jsx';
import { ChoiceField } from '../../ui/fields.jsx';
import { offerFile } from './backupFile.js';

export const SaveBackupSheet = ({ onClose }) => {
  const { system: { backup: texts }, shell } = useTexts();
  const { save: words } = texts;
  const hasPin = useHasPin();
  const [what, setWhat] = useState('without');
  const [code, setCode] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState(null);
  const [made, setMade] = useState(null);
  const formId = useId();
  const withKeys = what === 'with';
  useEffect(() => () => { if (made) URL.revokeObjectURL(made.url); }, [made]);

  const make = async () => {
    if (isBusy) return;
    setIsBusy(true);
    setError(null);
    try {
      setMade(offerFile(await (withKeys ? api.post('/backup/with-keys', { code }) : api.get('/backup'))));
      announce(words.done);
    } catch (problem) {
      setError(problem);
      announce(problemOf(problem, texts.codes));
    }
    setIsBusy(false);
  };
  if (made) {
    return (
      <Sheet title={words.title} onClose={onClose} footer={<Button kind="main" onClick={onClose}>{shell.close}</Button>}>
        <Notice tone="green" title={words.done}><span className="[overflow-wrap:anywhere]">{words.where(made.name)}</span></Notice>
        <a href={made.url} download={made.name} className="inline-flex min-h-[44px] w-fit items-center gap-2 rounded-lg font-semibold text-pink"><Download size={18} aria-hidden />{words.again}</a>
        {withKeys && <PinOffer code={code} />}
      </Sheet>
    );
  }
  return (
    <Sheet
      title={words.title}
      isBusy={isBusy}
      onClose={onClose}
      footer={(
        <>
          <Button kind="quiet" isWaiting={isBusy} onClick={onClose}>{shell.cancel}</Button>
          <Button kind="main" icon={Download} type="submit" form={formId} isWaiting={isBusy}>{isBusy ? words.making : texts.download}</Button>
        </>
      )}
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          // On a phone that is held sideways the empty field is further down.
          if (withKeys && !code) event.currentTarget.querySelector('input:not([type="radio"])').focus();
          else make();
        }}
        className="grid grid-cols-1 gap-4"
      >
        <ChoiceField
          asButtons
          label={words.what}
          options={[['without', words.without], ['with', words.with]]}
          value={what}
          onChange={(next) => {
            setWhat(next);
            setCode('');
            setError(null);
          }}
        />
        {!withKeys && <p className="text-soft">{words.withoutText}</p>}
        {withKeys && <Notice tone="red" icon={TriangleAlert} title={words.warning}>{words.warningText}</Notice>}
        {withKeys && (
          <CodeField
            hasPin={hasPin}
            help={words.codeHelp}
            value={code}
            error={error}
            onChange={(text) => {
              setCode(text);
              setError(null);
            }}
          />
        )}
        {withKeys && <p className="text-small text-soft">{words.google}</p>}
        <OtherProblem error={error} words={texts.codes} />
      </form>
    </Sheet>
  );
};
