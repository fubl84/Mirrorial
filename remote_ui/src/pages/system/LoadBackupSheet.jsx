import { useEffect, useId, useState } from 'react';
import { api } from '../../app/api.js';
import { CodeField, OtherProblem } from '../../app/CodeField.jsx';
import { useHasPin } from '../../app/pin.js';
import { PinOffer } from '../../app/PinSheet.jsx';
import { isAboutCode, problemOf } from '../../app/problem.js';
import { useNames } from '../../app/useNames.js';
import { groupChanges } from '../../settings/changes.js';
import { settings, useSettings } from '../../settings/index.js';
import { changeTexts } from '../../settings/words.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { More } from '../../ui/List.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { Sheet } from '../../ui/Sheet.jsx';
import { keysIn, linksTaken, readFile } from './backupFile.js';

const SHOWN = 8;
const PATIENCE = 90_000; // after loading the mirror works out its day anew before it answers

const Items = ({ title, children }) => (
  <div>
    <h3 className="font-semibold">{title}</h3>
    <ul className="mt-1 grid gap-1 text-soft">{children}</ul>
  </div>
);
const Changes = ({ changes }) => {
  const texts = useTexts();
  const names = useNames();
  const lines = changeTexts(groupChanges(changes), names, texts);
  const list = (some) => some.map((line) => <li key={line} className="[overflow-wrap:anywhere]">{line}</li>);
  if (!lines.length) return <p>{texts.system.backup.open.noChanges}</p>;
  return (
    <div>
      <Items title={texts.system.backup.open.changes}>{list(lines.slice(0, SHOWN))}</Items>
      {lines.length > SHOWN && <More label={texts.shell.bar.andMore(lines.length - SHOWN)}><ul className="grid gap-1 text-soft">{list(lines.slice(SHOWN))}</ul></More>}
    </div>
  );
};
const Keys = ({ title, keys, instead }) => keys.length > 0 && (
  <Items title={title}>
    {keys.map(({ name, text, address, before }) => (
      <li key={name}>
        {text}
        {address && <span className="block break-all text-small">{address}</span>}
        {before && <span className="block break-all text-small">{instead(before)}</span>}
      </li>
    ))}
  </Items>
);

export const LoadBackupSheet = ({ upload, onClose }) => {
  const texts = useTexts();
  const { shell, system: { backup }, format } = texts;
  const { open: words } = backup;
  const { secrets: stored, saved } = useSettings();
  const hasPin = useHasPin();
  const [file, setFile] = useState(null);
  const [code, setCode] = useState('');
  const [found, setFound] = useState(null); // the answer to a look
  const [isChanged, setIsChanged] = useState(false); // somebody has saved after the look
  const [isDone, setIsDone] = useState(false);
  const [busy, setBusy] = useState(words.looking);
  const [error, setError] = useState(null);
  const formId = useId();
  const hasKeys = file?.secrets !== undefined;

  const attempt = async (what, action) => {
    setBusy(what);
    setError(null);
    try {
      await action();
    } catch (problem) {
      setError(problem);
      announce(problemOf(problem, backup.codes));
      if (isAboutCode(problem)) setFound(null);
    }
    setBusy('');
  };
  const ask = (content, more) => api.post('/backup', { file: content, ...more }, { patience: PATIENCE });
  const look = async (content, typed) => setFound(await ask(content, { check: true, code: typed }));

  useEffect(() => {
    attempt(words.looking, async () => {
      const content = await readFile(upload);
      setFile(content);
      if (content?.secrets === undefined) await look(content);
    });
    // Once for a file. Another language is no reason to begin again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upload]);

  const load = () => attempt(words.loading, async () => {
    try {
      settings.take(await ask(file, { newest: found.newest, code: code || undefined }));
    } catch (problem) {
      if (problem.status !== 409) throw problem;
      setIsChanged(true);
      announce(words.changed);
      await look(file, code);
      return;
    }
    setIsDone(true);
    announce(words.done);
    // The answer has no word about a calendar that is here again without its link, and none about the earlier states.
    await Promise.all([settings.loadHistory(), settings.load({ isByItself: true })].map((step) => step.catch(() => {})));
  });

  const keys = found ? keysIn(file, found.secrets, stored, texts) : [];
  const taken = found ? linksTaken(file, saved, stored) : [];
  const isNothing = Boolean(found) && !found.changes.length && !keys.length;
  const replaced = keys.filter(({ how }) => how === 'replaced');
  const wantsCode = hasKeys && !found && !isDone;
  const isOver = isDone || isNothing || (!busy && !wantsCode && !found);
  return (
    <Sheet
      title={words.title}
      isBusy={Boolean(busy)}
      onClose={onClose}
      footer={(
        <>
          {isDone && <Button to="home">{words.toHome}</Button>}
          <Button kind={isOver ? 'main' : 'quiet'} isWaiting={Boolean(busy)} onClick={onClose}>{isOver ? shell.close : shell.cancel}</Button>
          {wantsCode && <Button kind="main" type="submit" form={formId} isWaiting={Boolean(busy) || !code}>{words.goOn}</Button>}
          {found && !isDone && !isNothing && <Button kind="main" isWaiting={Boolean(busy)} onClick={load}>{busy || words.load}</Button>}
        </>
      )}
    >
      <p className="text-soft [overflow-wrap:anywhere]">{upload.name}{file?.madeAt && !Number.isNaN(Date.parse(file.madeAt)) && <span className="block text-small">{words.from(format.when(file.madeAt))}</span>}</p>
      {isDone && <Notice tone="green" title={words.done}>{words.next}</Notice>}
      {isDone && hasKeys && <PinOffer code={code} />}
      {busy && !found && <p role="status">{busy}</p>}
      {wantsCode && (
        <form
          id={formId}
          onSubmit={(event) => {
            event.preventDefault();
            if (code && !busy) attempt(words.looking, () => look(file, code));
          }}
        >
          <CodeField
            autoFocus
            hasPin={hasPin}
            help={words.hasKeys}
            value={code}
            error={error}
            onChange={(text) => {
              setCode(text);
              setError(null);
            }}
          />
        </form>
      )}
      {isNothing && !isDone && <Notice>{words.nothing}</Notice>}
      {found && !isDone && !isNothing && (
        <>
          {isChanged && <Notice tone="amber">{words.changed}</Notice>}
          <Changes changes={found.changes} />
          <Keys title={words.replaces} keys={replaced} instead={words.instead} />
          <Keys title={words.brings} keys={keys.filter(({ how }) => how === 'new')} />
          {taken.length > 0 && (
            <Notice tone="amber" title={words.taken}>
              {taken.map(({ name, before }) => <span key={name} className="block [overflow-wrap:anywhere]">{words.takes(name, before)}</span>)}
              {words.takenText}
            </Notice>
          )}
          <p className="text-small text-soft">{[hasKeys ? words.otherKeysStay : words.keysStay, replaced.length ? words.noWayBack : words.wayBack].join(' ')}</p>
        </>
      )}
      <OtherProblem error={error} words={backup.codes} />
    </Sheet>
  );
};
