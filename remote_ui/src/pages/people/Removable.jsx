import { Trash2 } from 'lucide-react';
import { goTo } from '../../app/route.js';
import { settings, useSettings } from '../../settings/index.js';
import { bringBack, getAt, pathTo } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { RemovedRow } from '../../ui/List.jsx';

// A person, a place or a calendar goes with the next save. Until then its row says so, and can keep it. The focus goes with it,
// because the button that was pressed is gone.
//   path      where it stands in the settings
//   onRemove  () -> void, when more than this goes with it
export const RemoveButton = ({ path, name, onRemove = () => settings.set(path, undefined) }) => {
  const { saved } = useSettings();
  const { shell } = useTexts();
  const isSaved = getAt(saved, path) !== undefined;
  const remove = (event) => {
    const card = event.currentTarget.closest('section');
    onRemove();
    announce(isSaved ? shell.isRemoved(name) : shell.changes.removed(name));
    requestAnimationFrame(() => (card.querySelector(`[data-removed="${CSS.escape(path)}"] button`) ?? card.querySelector('button')).focus());
  };
  return <Button kind="quiet" icon={Trash2} aria-label={`${shell.remove}: ${name}`} onClick={remove} className="ml-auto">{shell.remove}</Button>;
};

export const Removed = ({ id, path, name }) => {
  const { saved } = useSettings();
  const keep = () => {
    settings.change((tree) => bringBack(tree, saved, path));
    goTo(`people${pathTo(id)}`);
  };
  return <li data-removed={path}><RemovedRow name={name} onKeep={keep} /></li>;
};
