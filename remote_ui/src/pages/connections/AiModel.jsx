/* eslint-disable no-restricted-syntax, react/jsx-no-literals -- words from before the new admin */
import { Field } from '../../ui/Field';
import { Tick } from '../../ui/old';
import { LlmConnectionTest, LlmTimeoutField } from './LlmConnectionTest';
import { LlmProviderFields } from './LlmProviderFields';
import { ModelNotice } from './ModelNotice';
import { Panel } from '../../ui/Panel';

const NAMES = 'The names of the family, and names after words like Mr or Frau, are taken out before. A first name of somebody else, as in "Party at Karl\'s", stays in.';
// What each mode lets out of the house.
const PRIVACY_MODES = {
  off: {
    label: 'Off',
    ai: 'The AI gets nothing.',
    others: 'Nothing from the calendars goes to other services. Only the way between places that you typed in here is looked up.',
  },
  'local-only': {
    label: 'Local only',
    ai: 'The AI is only used when it runs on the mirror itself, or on a computer whose address ends with ".local". It then gets titles, notes and places.',
    others: 'No trains, flights, ways or addresses from the calendars are looked up. The search for places is off too.',
  },
  'cloud-redacted': {
    label: 'Titles only',
    ai: `The AI gets titles, but no notes and no places. ${NAMES}`,
    others: 'Train and flight numbers are looked up, and the way between places that you typed in here. Addresses from the calendars are not.',
  },
  full: {
    label: 'Everything',
    ai: `The AI gets titles, notes and places. ${NAMES}`,
    others: 'Addresses from the calendars, train and flight numbers and ways are looked up.',
  },
};

const hiddenFromPasswordManagers = { autoCorrect: 'off', autoCapitalize: 'none', spellCheck: false, 'data-lpignore': 'true', 'data-1p-ignore': 'true' };

// Saved with the other changes of the page, except for the button of the notice.
//   onChange    (field, value) -> void
//   onSwitched  (model) -> void, the notice has saved another model
export const AiModel = ({ llmConfig, onChange, onSwitched }) => {
  const mode = PRIVACY_MODES[llmConfig.privacyMode];
  return (
    <>
      <ModelNotice llmConfig={llmConfig} onSwitched={onSwitched} />
      <Panel
        id="brief-ai"
        title="AI and privacy"
        summary={`${llmConfig.enabled ? `The AI is on, ${llmConfig.model}` : 'The AI is off'} · Privacy: ${mode.label}`}
        help="The AI only reads. It suggests who an entry is about, and finds things to take along in the notes. It never writes a text for the mirror. A work calendar is never sent to it."
      >
        <Tick
          label="Use the AI"
          help="The mirror also works without it."
          checked={llmConfig.enabled}
          onChange={(isOn) => onChange('enabled', isOn)}
        />
        <Field label="Privacy" help={<><span className="block">{mode.ai}</span><span className="mt-1 block">{mode.others}</span><span className="mt-1 block">In every mode the weather services get the rough position of your home, and an address that you save here is looked up once.</span></>}>
          {(control) => (
            <select {...control} value={llmConfig.privacyMode} onChange={(event) => onChange('privacyMode', event.target.value)}>
              {Object.entries(PRIVACY_MODES).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
            </select>
          )}
        </Field>
        <div className="grid gap-5 md:grid-cols-2">
          <LlmProviderFields llmConfig={llmConfig} onChange={onChange} />
          <Field label="API key" help={llmConfig.apiKeyConfigured ? 'A key is saved. Type a new one to replace it.' : 'You get it from the provider.'}>
            {(control) => (
              <input {...control} {...hiddenFromPasswordManagers} type="password" name="llm-api-key" autoComplete="section-llm new-password" value={llmConfig.apiKey || ''} onChange={(event) => onChange('apiKey', event.target.value)} />
            )}
          </Field>
          <Field label="Address of the server" help="Only for your own server or another provider. Leave it empty otherwise.">
            {(control) => (
              <input {...control} {...hiddenFromPasswordManagers} type="url" inputMode="url" name="llm-base-url" autoComplete="section-llm url" value={llmConfig.baseUrl || ''} onChange={(event) => onChange('baseUrl', event.target.value)} />
            )}
          </Field>
          <LlmTimeoutField llmConfig={llmConfig} onChange={onChange} />
        </div>
        <LlmConnectionTest llmConfig={llmConfig} />
      </Panel>
    </>
  );
};
