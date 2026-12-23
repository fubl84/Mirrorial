import { useId } from 'react';
import { LABEL_CLASS } from '../../ui/styles';

// One of a few, each shown as it looks. A radio group, so the arrow keys go through it.
//   options   [{ id, label, content? }]   content: what is shown for the label
//   value     the id of the chosen one, or something else when none of them is
//   children  more to choose from, behind the options
export const Choices = ({ legend, options, value, onChange, children }) => {
  const group = useId();
  return (
    <fieldset>
      <legend className={LABEL_CLASS}>{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(({ id, label, content }) => (
          <label key={id} title={content ? label : undefined} className="cursor-pointer">
            <input type="radio" name={group} value={id} checked={value === id} onChange={() => onChange(id)} className="peer sr-only" />
            <span className="flex h-11 min-w-11 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 px-3 text-sm font-semibold text-slate-200 transition hover:border-slate-500 peer-checked:border-[#ff8bbf] peer-checked:bg-[#ff8bbf]/20 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-[#ff8bbf] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-slate-900">
              {content ?? label}
              {content && <span className="sr-only">{label}</span>}
            </span>
          </label>
        ))}
        {children}
      </div>
    </fieldset>
  );
};
