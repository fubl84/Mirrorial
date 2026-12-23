import { useState } from 'react';
import { Save } from 'lucide-react';
import { Sheet } from '../ui/Sheet';
import { BUTTON_CLASS, PRIMARY_BUTTON_CLASS, QUIET_BUTTON_CLASS } from '../ui/styles';

// The one place to save what was changed in a form. It is there as long as something is not saved.
export const SaveBar = ({ parts, saving, problem, onSave, onDiscard }) => {
  const [isAsking, setIsAsking] = useState(false);
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-700 bg-slate-900/95 px-4 py-3 shadow-2xl shadow-black backdrop-blur" role="region" aria-label="Unsaved changes">
      <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 text-sm" role="status">
          <div className="font-semibold text-white">Not saved yet: {parts.join(', ')}</div>
          {problem && <div className="mt-1 text-amber-300">Not saved. {problem}</div>}
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2">
          <button type="button" onClick={() => setIsAsking(true)} disabled={saving} className={QUIET_BUTTON_CLASS}>Discard</button>
          <button type="button" onClick={onSave} disabled={saving} className={`flex items-center gap-2 ${PRIMARY_BUTTON_CLASS}`}>
            <Save size={18} aria-hidden /> {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>
      {isAsking && (
        <Sheet
          title="Discard the changes?"
          onClose={() => setIsAsking(false)}
          footer={(
            <>
              <button type="button" onClick={() => setIsAsking(false)} className={BUTTON_CLASS}>Keep them</button>
              <button type="button" onClick={onDiscard} className={PRIMARY_BUTTON_CLASS}>Discard</button>
            </>
          )}
        >
          <p className="text-sm">What you changed and did not save is lost: {parts.join(', ')}.</p>
        </Sheet>
      )}
    </div>
  );
};
