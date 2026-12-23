/* eslint-disable no-restricted-syntax -- words from before the new admin */
import { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../api';
import { Field } from '../../ui/Field';

const FALLBACK_PROVIDERS = {
  openai: { label: 'OpenAI', models: [] },
  anthropic: { label: 'Anthropic', models: [] },
  google: { label: 'Google', models: [] },
  custom: { label: 'Custom / local', models: [] },
};

// Old OpenAI models that are not in the suggestions any more. They are replaced when the provider changes.
const OLD_OPENAI_MODEL = /^gpt-(4|5-mini|5-nano|5\.4-nano)/;

// Provider and model fields. The suggestions come from the backend (src/llm/models.js) so there is one
// place to keep them current. Any model name can still be typed in.
export const LlmProviderFields = ({ llmConfig, onChange }) => {
  const [providers, setProviders] = useState(FALLBACK_PROVIDERS);

  useEffect(() => {
    let cancelled = false;
    axios.get(`${API_BASE}/llm/providers`)
      .then((response) => {
        if (!cancelled && response.data?.providers) {
          setProviders(response.data.providers);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const current = providers[llmConfig.provider] || FALLBACK_PROVIDERS.openai;
  const suggestions = current.models || [];

  const changeProvider = (nextProvider) => {
    onChange('provider', nextProvider);
    // A model name that belongs to another provider can never work here.
    const belongsElsewhere = Object.entries(providers)
      .filter(([id]) => id !== nextProvider)
      .some(([, info]) => (info.models || []).some((model) => model.id === llmConfig.model));
    const first = providers[nextProvider]?.models?.[0]?.id;
    if (first && (!llmConfig.model || belongsElsewhere || OLD_OPENAI_MODEL.test(llmConfig.model))) {
      onChange('model', first);
    }
  };

  return (
    <>
      <Field label="Provider">
        {(control) => (
          <select {...control} value={llmConfig.provider} onChange={(event) => changeProvider(event.target.value)}>
            {Object.entries(providers).map(([id, info]) => (
              <option key={id} value={id}>{info.label}</option>
            ))}
          </select>
        )}
      </Field>
      <div>
        <Field label="Model" help="You can type any model that the provider has. Test connection checks it.">
          {(control) => (
            <input
              {...control}
              type="text"
              list="llm-model-suggestions"
              value={llmConfig.model || ''}
              onChange={(event) => onChange('model', event.target.value)}
              spellCheck={false}
              autoCapitalize="none"
            />
          )}
        </Field>
        <datalist id="llm-model-suggestions">
          {suggestions.map((model) => <option key={model.id} value={model.id}>{model.note}</option>)}
        </datalist>
        {suggestions.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {suggestions.map((model) => (
              <button
                key={model.id}
                type="button"
                aria-pressed={llmConfig.model === model.id}
                onClick={() => onChange('model', model.id)}
                title={model.note}
                className={`rounded-lg border px-3 py-2 text-xs transition ${llmConfig.model === model.id ? 'border-[#ff8bbf] text-white' : 'border-slate-700 text-slate-300 hover:text-white'}`}
              >
                {model.id}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
};
