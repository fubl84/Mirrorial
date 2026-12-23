import { useEffect, useId, useRef } from 'react';
import { forgetWanted, route } from '../app/route.js';
import { useStore } from '../settings/createStore.js';
import { useSetting } from '../settings/index.js';
import { useTexts } from '../texts/index.js';

// What a field knows. With `path` it is a setting: label, value and "Not saved" come from there, and it changes the draft.
// Without a path it stands in a sheet and gets `label`, `value` and `onChange`. It has both when it writes more than one place.
//   error  a text, for what is wrong before the mirror has seen it
//   -> { id, label, help, error, isChanged, value, set, choices, frame, control }
//      frame    for the element around it, a link from another page finds the field there
//      control  for the input itself
export const useField = ({ path, label, help, error, value, onChange }) => {
  const id = useId();
  const texts = useTexts();
  const setting = useSetting(path);
  const { wanted } = useStore(route);
  const element = useRef(null);
  const isWanted = Boolean(path) && wanted?.key === setting.key;

  useEffect(() => {
    if (!isWanted || !element.current) return;
    // It can stand behind "More".
    for (let box = element.current.closest('details'); box; box = box.parentElement.closest('details')) box.open = true;
    const find = (what) => element.current.querySelector(what);
    (find('input:checked') ?? find('input, select, textarea, button') ?? element.current).focus();
    element.current.scrollIntoView({ block: 'center' });
    forgetWanted();
  }, [isWanted]);

  const problem = error || (setting.error && (texts.shell.codes[setting.error] ?? texts.shell.codes.other));
  const isChanged = setting.isChanged;
  const notes = [help && `${id}-help`, isChanged && `${id}-changed`, problem && `${id}-error`].filter(Boolean).join(' ');
  return {
    id,
    label: label ?? setting.label,
    help,
    error: problem,
    isChanged,
    value: onChange ? value : setting.value,
    set: onChange ?? setting.set,
    choices: texts[setting.page]?.choices?.[setting.name],
    frame: { ref: element, 'data-setting': path },
    control: { id, 'aria-describedby': notes || undefined, 'aria-invalid': problem ? true : undefined },
  };
};
