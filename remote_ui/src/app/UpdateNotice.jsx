import { CircleCheck, PackageOpen } from 'lucide-react';
import { useStore } from '../settings/createStore.js';
import { useSettings } from '../settings/index.js';
import { useTexts } from '../texts/index.js';
import { Button } from '../ui/Button.jsx';
import { Notice } from '../ui/Notice.jsx';
import { route } from './route.js';
import { UPDATES, forgetUpdate, newsOf, updates, wordsOf } from './updates.js';

// How far an update is, and how it ended. On every page at the top, and in its card on System when somebody is there.
export const UpdateNotice = () => {
  const { shell } = useTexts();
  const { changes } = useSettings();
  const isAtCard = useStore(route).address === UPDATES;
  const news = newsOf(useStore(updates));
  if (!news) return null;
  const { is, isLate } = news;
  const { title, text } = wordsOf(news, shell.update, changes.length > 0);
  const tone = ((is === 'failed' || isLate) && 'amber') || (is === 'done' ? 'green' : 'plain');
  return (
    <Notice
      tone={tone}
      icon={is === 'done' ? CircleCheck : PackageOpen}
      title={title}
      action={(
        <div className="flex flex-wrap gap-2">
          {is === 'old' && !changes.length && <Button onClick={() => window.location.reload()}>{shell.broken.reload}</Button>}
          {(is === 'done' || is === 'failed') && <Button kind="quiet" onClick={forgetUpdate}>{shell.update.gotIt}</Button>}
          {is !== 'old' && !isAtCard && <Button to={UPDATES}>{is === 'done' ? shell.update.whatIsNew : shell.update.look}</Button>}
        </div>
      )}
    >
      {text}
    </Notice>
  );
};
