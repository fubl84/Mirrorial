import { useId } from 'react';
import { IconTile } from '../../ui/Lead.jsx';
import { TriangleAlert } from 'lucide-react';

// What stands beside the picture, on a phone below it.
//   action  a button beside the title
export const SidePanel = ({ now, icon, title, action, children }) => {
  const id = useId();
  return (
    <section data-panel aria-labelledby={id} className="min-w-0 rounded-card border border-line bg-card p-4 md:px-[22px] md:py-5">
      <div className="mb-3 flex min-h-[44px] items-center gap-3">
        <span className="hidden md:block"><IconTile icon={icon} tone="text-pink" /></span>
        <h2 id={id} tabIndex={-1} className="min-w-0 flex-1 text-title font-bold leading-snug">{title}</h2>
        {action}
      </div>
      <div className="grid grid-cols-1 gap-4">
        {now.note && <p className="flex gap-2 rounded-control bg-raised px-3.5 py-2.5 text-small text-ink"><TriangleAlert size={18} aria-hidden className="mt-px shrink-0 text-amber" />{now.note}</p>}
        {children}
      </div>
    </section>
  );
};
