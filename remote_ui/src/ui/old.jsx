import { SwitchField, WordsField as NewWordsField } from './fields.jsx';

// The names under which the files from before the new admin know these fields. A page of the new admin takes them from
// fields.jsx. This file goes away with its last reader.
export const Tick = ({ checked, onChange, disabled, ...props }) => <fieldset disabled={disabled} className="min-w-0"><SwitchField {...props} value={checked} onChange={onChange} /></fieldset>;
export const WordsField = ({ words, ...props }) => <NewWordsField {...props} value={words} />;
