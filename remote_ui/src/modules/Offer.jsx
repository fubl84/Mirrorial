import { IconTile } from '../ui/Lead.jsx';
import { iconOf } from './index.js';

// What somebody can put on the mirror, or into the Slides.
//   type      of the module
//   sub       what it shows
//   children  a button beside it
export const Offer = ({ type, title, sub, onClick, children }) => (
  <li className="flex items-center gap-2 py-1.5">
    <button type="button" onClick={onClick} className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3.5 rounded-control text-left hover:bg-raised">
      <IconTile icon={iconOf(type)} />
      <span className="min-w-0">
        <span className="block font-semibold leading-snug">{title}</span>
        <span className="block text-small text-soft">{sub}</span>
      </span>
    </button>
    {children}
  </li>
);

export const OffersTitle = ({ children }) => <h3 className="text-small font-semibold text-soft">{children}</h3>;
