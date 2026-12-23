import { useId, useState } from 'react';
import { ChevronDown, Pipette } from 'lucide-react';
import { useTexts } from '../texts/index.js';
import { Field, FieldGroup, NotSaved, Notes } from './Field.jsx';
import { GOOD_COLORS } from './goodColors.js';
import { chipClass } from './styles.js';
import { useField } from './useField.js';

// Every kind of field. Each takes `path`, or `label`, `value` and `onChange` (see Field.jsx).

//   type, maxLength, placeholder ...  go to the input
export const TextField = ({ path, label, help, error, value, onChange, type = 'text', ...input }) => (
  <Field {...{ path, label, help, error, value, onChange }}>
    {(control, field) => <input autoComplete="off" {...input} {...control} type={type} value={field.value ?? ''} onChange={(event) => field.set(event.target.value)} />}
  </Field>
);

//   min, max  the day as "2021-05-04"
export const DateField = (props) => <TextField {...props} type="date" />;

const numberIn = (text) => (/^\s*-?\d+\s*$/.test(text) ? Number(text) : null);

// A whole number. What is typed stays as it is, and whether it can be is checked when somebody leaves the field. A text that is
// no number goes into the draft as it is. So it counts as a change, and the mirror refuses it.
//   min, max  both, they stand in the reason
export const NumberField = ({ min, max, unit, ...props }) => {
  const { shell } = useTexts();
  const [typed, setTyped] = useState(null); // { text } while somebody types
  const { value } = useField(props);
  const isFine = (number) => Number.isInteger(number) && number >= min && number <= max;
  const step = (set, by) => { if (isFine(value + by)) set(value + by); };
  return (
    <Field {...props} error={props.error || (!typed && !isFine(value) ? shell.between(min, max) : undefined)}>
      {(control, field) => (
        <span className="flex items-center gap-3">
          <input
            {...control}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={typed?.text ?? String(field.value ?? '')}
            onChange={({ target: { value: text } }) => {
              setTyped({ text });
              field.set(numberIn(text) ?? text);
            }}
            onBlur={() => setTyped(null)}
            onKeyDown={(event) => {
              const by = { ArrowUp: 1, ArrowDown: -1 }[event.key];
              if (!by) return;
              event.preventDefault();
              setTyped(null);
              step(field.set, by);
            }}
          />
          {unit && <span className="shrink-0 text-soft">{unit}</span>}
        </span>
      )}
    </Field>
  );
};

const wordsIn = (text) => [...new Set(text.split(',').map((word) => word.trim()).filter(Boolean))];

// Several words with commas between them. The text stays as it is typed, because a comma at its end is no word yet.
export const WordsField = ({ path, label, help, error, value, onChange, ...input }) => {
  const [typed, setTyped] = useState(null);
  return (
    <Field {...{ path, label, help, error, value, onChange }}>
      {(control, field) => (
        <input
          autoComplete="off"
          {...input}
          {...control}
          type="text"
          value={typed ?? (field.value ?? []).join(', ')}
          onChange={(event) => {
            setTyped(event.target.value);
            field.set(wordsIn(event.target.value));
          }}
          onBlur={() => setTyped(null)}
        />
      )}
    </Field>
  );
};

// A select and a radio button only know texts. The settings also have numbers.
const pairsOf = (choices = {}) => (Array.isArray(choices) ? choices : Object.entries(choices));
const likeBefore = (value, text) => (typeof value === 'number' ? Number(text) : text);

// One of many.
//   options  [[value, text]]. Without them they come from the texts of the page, `choices`
export const SelectField = ({ options, ...props }) => {
  const { choices } = useField(props);
  const pairs = pairsOf(options ?? choices);
  return (
    <Field {...props}>
      {(control, field) => (
        <span className="relative block">
          <select {...control} className={`${control.className} appearance-none pr-10`} value={field.value ?? ''} onChange={(event) => field.set(likeBefore(field.value, event.target.value))}>
            {/* What is stored and is none of them stays, and is seen. */}
            {!pairs.some(([id]) => String(id) === String(field.value ?? '')) && <option value={field.value ?? ''}>{field.value ?? ''}</option>}
            {pairs.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
          </select>
          <ChevronDown size={18} aria-hidden className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
        </span>
      )}
    </Field>
  );
};

// On or off. The text stands beside it and can be pressed too.
export const SwitchField = (props) => {
  const field = useField(props);
  const { id, label, isChanged, value, set, frame, control } = field;
  return (
    <div {...frame} className="flex items-center gap-4 py-1.5">
      <div className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-3">
          <label htmlFor={id} className="cursor-pointer py-1 font-semibold">{label}</label>
          {isChanged && <NotSaved id={`${id}-changed`} />}
        </span>
        <span className="-mt-1.5 block"><Notes field={field} /></span>
      </div>
      <label className="relative flex h-11 w-[50px] shrink-0 cursor-pointer items-center">
        <input {...control} type="checkbox" role="switch" checked={Boolean(value)} onChange={(event) => set(event.target.checked)} className="peer absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-full" />
        <span aria-hidden className={`pointer-events-none h-[30px] w-full rounded-full border bg-[#2b344d] transition peer-checked:border-pink peer-checked:bg-pink ${isChanged ? 'border-amber' : 'border-control'}`} />
        <span aria-hidden className="pointer-events-none absolute left-[4px] h-[22px] w-[22px] rounded-full bg-[#dfe5f1] transition peer-checked:translate-x-[20px] peer-checked:bg-onpink" />
      </label>
    </div>
  );
};

const SEGMENT = 'flex min-h-[38px] min-w-[44px] items-center justify-center rounded-[10px] px-3.5 text-label font-semibold text-soft transition peer-checked:bg-raised peer-checked:text-ink peer-checked:shadow-[inset_0_0_0_1px_theme(colors.pink)]';

const Option = ({ group, id, text, content, isOn, isSegment, onChoose }) => (
  <label title={content ? text : undefined} className={`relative cursor-pointer ${isSegment ? 'flex min-h-[44px] items-center' : ''}`}>
    <input type="radio" name={group} value={id} checked={isOn} onChange={() => onChoose(id)} className={`peer absolute inset-0 h-full w-full cursor-pointer appearance-none ${isSegment ? 'rounded-control' : 'rounded-full'}`} />
    <span className={`pointer-events-none ${isSegment ? SEGMENT : chipClass(isOn, Boolean(content))}`}>
      {content ?? text}
      {content && <span className="sr-only">{text}</span>}
    </span>
  </label>
);

// One of a few that are all in view. The arrow keys go through them.
//   options    [[value, text, what is shown for the text]], or from the texts of the page
//   asButtons  each one by itself, for icons and colours
//   children   more to choose from
export const ChoiceField = ({ options, asButtons = false, children, ...props }) => {
  const group = useId();
  const field = useField(props);
  const { value, set, choices, isChanged } = field;
  const around = `inline-flex max-w-full flex-wrap rounded-control border px-[3px] ${isChanged ? 'border-amber' : 'border-control'}`;
  return (
    <FieldGroup field={field} role="radiogroup">
      <div className={asButtons ? 'flex flex-wrap gap-2' : around}>
        {pairsOf(options ?? choices).map(([id, text, content]) => (
          <Option key={id} {...{ group, id, text, content }} isSegment={!asButtons} isOn={String(value ?? '') === String(id)} onChoose={(chosen) => set(likeBefore(value, chosen))} />
        ))}
        {children}
      </div>
    </FieldGroup>
  );
};

const Swatch = ({ color }) => <span aria-hidden className="h-6 w-6 rounded-full shadow-[inset_0_0_0_2px_rgba(255,255,255,0.25)]" style={{ background: color }} />;

//   standard  what "Standard" stores: '', or null when the setting goes away. Without it a colour has to be chosen
export const ColorField = ({ standard, ...props }) => {
  const { shell } = useTexts();
  const { value = '', set } = useField(props);
  const choose = (color) => set(color || (standard ?? undefined));
  // A stored colour can be written in capital letters.
  const colors = Object.entries(GOOD_COLORS).map(([name, color]) => [color === value.toLowerCase() ? value : color, shell.colors[name], <Swatch key={name} color={color} />]);
  const isOwn = Boolean(value) && !colors.some(([color]) => color === value);
  return (
    <ChoiceField {...props} asButtons value={value} onChange={choose} options={[...(standard === undefined ? [] : [['', shell.colors.standard]]), ...colors]}>
      <label className={`relative cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-pink ${chipClass(isOwn)}`}>
        {isOwn ? <Swatch color={value} /> : <Pipette size={18} aria-hidden />}
        {shell.colors.other}
        <input type="color" value={value || '#888888'} onChange={(event) => choose(event.target.value)} className="absolute -inset-px h-[calc(100%+2px)] w-[calc(100%+2px)] cursor-pointer rounded-full opacity-0" />
      </label>
    </ChoiceField>
  );
};
