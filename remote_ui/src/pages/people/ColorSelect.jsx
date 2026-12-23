import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useSettings } from '../../settings/index.js';
import { getAt } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { Field } from '../../ui/Field.jsx';
import { Dot } from '../../ui/Lead.jsx';
import { GOOD_COLORS } from '../../ui/goodColors.js';
import { nameOfColor } from './colorNames.js';

const OTHER = 'other';

// The colour of a calendar.
//   standard  what it is without a colour of its own, in words
//   shown     the colour that it has then
export const ColorSelect = ({ path, standard, shown, help }) => {
  const { shell } = useTexts();
  const { saved } = useSettings();
  const [isOwn, setIsOwn] = useState(false);
  const stored = getAt(saved, path);
  // The stored colour takes the place of the one that it looks like, so that it can be chosen again.
  const colors = { ...GOOD_COLORS, ...(stored && nameOfColor(stored) && { [nameOfColor(stored)]: stored }) };
  return (
    <Field path={path} help={help}>
      {(control, { value, set }) => {
        const isOther = isOwn || (Boolean(value) && !Object.values(colors).includes(value));
        const choose = (color) => {
          setIsOwn(color === OTHER);
          if (color !== OTHER) set(color || undefined);
        };
        return (
          <>
            <span className="relative block">
              <span className="pointer-events-none absolute left-3.5 top-1/2 flex -translate-y-1/2"><Dot color={value || shown} /></span>
              <select {...control} className={`${control.className} appearance-none pl-11 pr-10`} value={isOther ? OTHER : value ?? ''} onChange={(event) => choose(event.target.value)}>
                <option value="">{standard}</option>
                {Object.entries(colors).map(([name, color]) => <option key={name} value={color}>{shell.colors[name]}</option>)}
                <option value={OTHER}>{shell.colors.other}</option>
              </select>
              <ChevronDown size={18} aria-hidden className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
            </span>
            {isOther && <input type="color" aria-label={shell.colors.other} value={value || '#888888'} onChange={(event) => set(event.target.value)} className="mt-2 block h-11 w-full cursor-pointer rounded-xl border border-control bg-input p-1.5" />}
          </>
        );
      }}
    </Field>
  );
};
