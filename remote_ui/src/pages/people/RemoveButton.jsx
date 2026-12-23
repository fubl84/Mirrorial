import { Trash2 } from 'lucide-react';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';

export const RemoveButton = ({ name, onClick }) => {
  const { shell } = useTexts();
  return <Button kind="quiet" icon={Trash2} aria-label={`${shell.remove}: ${name}`} onClick={onClick} className="ml-auto">{shell.remove}</Button>;
};
