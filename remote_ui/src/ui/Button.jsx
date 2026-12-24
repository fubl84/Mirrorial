import { Plus, Trash2 } from 'lucide-react';
import { hrefOf } from '../app/route.js';
import { useTexts } from '../texts/index.js';
import { BUTTON_CLASS, DANGER_BUTTON_CLASS, ICON_BUTTON_CLASS, PRIMARY_BUTTON_CLASS, QUIET_BUTTON_CLASS } from './styles.js';

const KINDS = { normal: BUTTON_CLASS, main: PRIMARY_BUTTON_CLASS, quiet: QUIET_BUTTON_CLASS, danger: DANGER_BUTTON_CLASS };

// While something runs a button waits. It keeps the focus, so that nobody has to look for the place again.
const waiting = (isWaiting, onClick) => (isWaiting ? { 'aria-disabled': true, onClick: (event) => event.preventDefault() } : { onClick });

//   kind  'main' for the one that the page is about, 'quiet', 'danger' or nothing
//   icon  of lucide-react
//   to    an address of the page: then it is a link
export const Button = ({ kind = 'normal', icon: Icon, to, isWaiting, onClick, className = '', children, ...rest }) => {
  const Tag = to ? 'a' : 'button';
  return (
    <Tag {...(to ? { href: hrefOf(to) } : { type: 'button' })} {...rest} {...waiting(isWaiting, onClick)} className={`${KINDS[kind]} ${className}`}>
      {Icon && <Icon size={18} aria-hidden className="shrink-0" />}
      {children}
    </Tag>
  );
};

// A button with an icon alone. `label` says what it does.
export const IconButton = ({ icon: Icon, label, isWaiting, onClick, className = '', ...rest }) => (
  <button type="button" {...rest} {...waiting(isWaiting, onClick)} aria-label={label} title={label} className={`${ICON_BUTTON_CLASS} ${className}`}>
    <Icon size={20} aria-hidden />
  </button>
);

// Beside the title of a card with a list. What comes is in the title, so the button only says "Add".
//   what  comes, for a screen reader: "Add: Route"
export const AddButton = ({ what, onClick }) => {
  const { shell } = useTexts();
  return <Button icon={Plus} aria-label={`${shell.add}: ${what}`} onClick={onClick}>{shell.add}</Button>;
};

// At the end of an open row. It is not red, because the thing is still there until somebody saves.
export const RemoveButton = ({ name, onClick }) => {
  const { shell } = useTexts();
  return <Button kind="quiet" icon={Trash2} aria-label={`${shell.remove}: ${name}`} onClick={onClick} className="-mr-4 ml-auto">{shell.remove}</Button>;
};
