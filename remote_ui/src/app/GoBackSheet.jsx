import { settings, useSettings } from '../settings/index.js';
import { useTexts } from '../texts/index.js';
import { Button } from '../ui/Button.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { StateText } from './LastChanges.jsx';
import { problemOf } from './problem.js';
import { useNames } from './useNames.js';

// Going back to an earlier state did not work, or somebody has saved something in the meantime that would be lost too.
export const GoBackSheet = () => {
  const { shell } = useTexts();
  const { back } = useSettings();
  const names = useNames();
  if (back?.step === 'asking') {
    return (
      <Sheet
        title={shell.back.title}
        onClose={settings.stay}
        footer={(
          <>
            <Button kind="quiet" onClick={settings.stay}>{shell.cancel}</Button>
            <Button kind="main" onClick={() => settings.goBack(back.id, back.newest)}>{shell.back.anyway}</Button>
          </>
        )}
      >
        <p className="text-soft">{shell.back.text}</p>
        <ul className="divide-y divide-line">{back.lost.map((state) => <li key={state.id} className="flex py-2.5"><StateText state={state} names={names} /></li>)}</ul>
      </Sheet>
    );
  }
  if (back?.step === 'failed') {
    return <Sheet title={shell.back.failed} onClose={settings.stay} footer={<Button kind="main" onClick={settings.stay}>{shell.close}</Button>}><p>{problemOf(back.error)}</p></Sheet>;
  }
  return null;
};
