import { useId, useState } from 'react';
import { FIELD_CLASS, HELP_CLASS, LABEL_CLASS } from './styles';

// A label, its control and a line of help. children: (props of the control) => the control
//   id  only for a control that a link of another page leads to
export const Field = ({ label, help, id: given, children }) => {
  const own = useId();
  const id = given ?? own;
  return (
    <div>
      <label htmlFor={id} className={LABEL_CLASS}>{label}</label>
      {children({ id, className: FIELD_CLASS, 'aria-describedby': help ? `${id}-help` : undefined })}
      {help && <div id={`${id}-help`} className={HELP_CLASS}>{help}</div>}
    </div>
  );
};

const wordsIn = (text) => text.split(',').map((word) => word.trim()).filter(Boolean);

const WordsInput = ({ words, onChange, ...control }) => {
  const [text, setText] = useState(words.join(', '));
  // The text stays as it was typed, because a comma at its end is no word yet. It only goes when somebody else changed the words.
  const isMine = wordsIn(text).join() === words.join();
  return (
    <input
      {...control}
      type="text"
      autoComplete="off"
      value={isMine ? text : words.join(', ')}
      onChange={(event) => {
        setText(event.target.value);
        onChange(wordsIn(event.target.value));
      }}
    />
  );
};

// A list of words in one field, with commas between them.
export const WordsField = ({ label, help, ...input }) => (
  <Field label={label} help={help}>{(control) => <WordsInput {...control} {...input} />}</Field>
);

export const Tick = ({ label, help, checked, onChange, disabled }) => (
  <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
    <input
      type="checkbox"
      className="mt-0.5 h-5 w-5 shrink-0 accent-[#ff8bbf]"
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
    />
    <span>
      <span className="block text-sm font-medium text-white">{label}</span>
      {help && <span className="mt-1 block text-xs text-slate-400">{help}</span>}
    </span>
  </label>
);
