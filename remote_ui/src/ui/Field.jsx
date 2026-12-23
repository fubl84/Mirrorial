import { TriangleAlert } from 'lucide-react';
import { useTexts } from '../texts/index.js';
import { fieldClass } from './styles.js';
import { useField } from './useField.js';

export const NotSaved = ({ id }) => (
  <span id={id} className="inline-flex items-center gap-1.5 text-small font-semibold text-amber">
    <span aria-hidden className="h-2 w-2 rounded-full bg-amber" />
    {useTexts().shell.notSaved}
  </span>
);

const Label = ({ field: { id, label, isChanged }, isGroup }) => {
  const Tag = isGroup ? 'span' : 'label';
  return (
    <span className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3">
      <Tag {...(isGroup ? { id: `${id}-label` } : { htmlFor: id })} className="text-label font-semibold">{label}</Tag>
      {isChanged && <NotSaved id={`${id}-changed`} />}
    </span>
  );
};
export const Notes = ({ field: { id, help, error } }) => (
  <>
    {error && <p id={`${id}-error`} className="mt-1.5 flex gap-1.5 text-small font-semibold text-red"><TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0" />{error}</p>}
    {help && <p id={`${id}-help`} className="mt-1.5 text-small text-soft">{help}</p>}
  </>
);

// Label, control, what is wrong and a line of help.
//   children  (control, { value, set }) -> the input
export const Field = ({ children, ...props }) => {
  const field = useField(props);
  const { frame, control, value, set, isChanged, error } = field;
  return (
    <div {...frame} className="min-w-0">
      <Label field={field} />
      {children({ ...control, className: fieldClass({ isChanged, isWrong: Boolean(error) }) }, { value, set })}
      <Notes field={field} />
    </div>
  );
};

// The same around several buttons that belong together.
//   role  'group' or 'radiogroup'
export const FieldGroup = ({ field, role = 'group', children }) => {
  const { id, frame, control } = field;
  return (
    <div {...frame} role={role} aria-labelledby={`${id}-label`} aria-describedby={control['aria-describedby']} tabIndex={-1} className="min-w-0">
      <Label field={field} isGroup />
      {children}
      <Notes field={field} />
    </div>
  );
};
