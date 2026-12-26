import { useEffect, useRef, useState } from 'react';
import { api } from '../../app/api.js';
import { problemOf } from '../../app/problem.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Block } from '../../ui/Block.jsx';
import { Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { List, Row } from '../../ui/List.jsx';
import { ActionProblem } from '../../ui/Panel.jsx';
import { Sheet } from '../../ui/Sheet.jsx';
import { useLoaded } from '../../ui/useLoaded.js';
import { keepFocus } from '../../ui/focus.js';

const CARD = 'old-copies';
const PATH = '/settings/old-copies';
const askCopies = () => api.get(PATH, { isByItself: true });
// A power cut can damage several files at once, so each one says what was in it: "secrets.json.damaged-2026-03-17T18-20-00".
const nameOf = ({ name, kind }, texts) => (kind === 'damaged' ? texts.damaged[name.split('.')[0]] : texts.kinds[kind]);

const DeleteSheet = ({ copy, onDeleted, onClose }) => {
  const { name, kind, at } = copy;
  const { system: { copies: texts }, shell, format } = useTexts();
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const remove = async () => {
    setIsBusy(true);
    setProblem('');
    try {
      await api.delete(`${PATH}/${encodeURIComponent(name)}`);
    } catch (error) {
      // Another device was faster. It is gone, and that was wanted.
      if (error.code !== 'no_such_copy') {
        setIsBusy(false);
        setProblem(problemOf(error));
        return;
      }
    }
    onClose();
    onDeleted();
    announce(texts.isDeleted);
  };
  return (
    <Sheet
      title={texts.ask}
      isBusy={isBusy}
      onClose={onClose}
      footer={<><Button kind="quiet" isWaiting={isBusy} onClick={onClose}>{shell.cancel}</Button><Button kind="danger" isWaiting={isBusy} onClick={remove}>{texts.delete}</Button></>}
    >
      <p className="font-semibold">{nameOf(copy, texts)}<span className="block text-small font-normal text-soft">{format.when(at)}</span></p>
      <p>{texts.why[kind]}</p>
      {problem && <ActionProblem text={problem} />}
    </Sheet>
  );
};

// Only there when there are any.
export const OldCopies = () => {
  const { system: { copies: texts }, format } = useTexts();
  const { data, reload } = useLoaded(askCopies);
  const [asked, setAsked] = useState(null);
  const isDeleted = useRef(false);
  // When the row is off the page and not when the answer is there: on a busy computer that comes later.
  useEffect(() => {
    if (isDeleted.current) keepFocus(CARD);
    isDeleted.current = false;
  }, [data]);
  if (!data?.oldCopies.length) return null;
  return (
    <Block id="copies">
      <Card id={CARD} title={texts.title} help={texts.help}>
        <List label={texts.title}>
          {data.oldCopies.map((copy) => (
            <Row
              key={copy.name}
              title={nameOf(copy, texts)}
              sub={format.when(copy.at)}
              action={<Button aria-label={texts.deleteIt(`${nameOf(copy, texts)}, ${format.when(copy.at)}`)} onClick={() => setAsked(copy)}>{texts.delete}</Button>}
            />
          ))}
        </List>
        {asked && <DeleteSheet copy={asked} onDeleted={() => { isDeleted.current = true; reload(); }} onClose={() => setAsked(null)} />}
      </Card>
    </Block>
  );
};
