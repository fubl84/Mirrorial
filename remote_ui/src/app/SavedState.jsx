import { CircleCheck, CircleDot } from 'lucide-react';
import { countThings } from '../settings/changes.js';
import { useSettings } from '../settings/index.js';
import { useTexts } from '../texts/index.js';

const Both = ({ long, short }) => <><span className="max-xl:hidden">{long}</span><span className="xl:hidden">{short}</span></>;

// Whether everything is saved. It stands in the header of every page.
export const SavedState = () => {
  const { shell } = useTexts();
  const { changes, save } = useSettings();
  const count = countThings(changes);
  const look = 'inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-small font-semibold md:min-h-[40px] md:gap-2 md:px-4 md:text-label';
  if (save.step === 'saving') return <p className={`${look} border-line text-soft`}>{shell.saving}</p>;
  if (count) return <p className={`${look} border-amber/50 bg-amber/10 text-amber`}><CircleDot size={17} aria-hidden /><Both long={shell.unsaved(count)} short={shell.unsavedShort(count)} /></p>;
  return <p className={`${look} border-line text-soft`}><CircleCheck size={17} aria-hidden className="text-green" /><Both long={shell.saved} short={shell.savedShort} /></p>;
};
