import { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../api';

const formatDay = (day) => new Date(day).toLocaleDateString('en-GB', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});

const NOTICES = {
  retires: {
    text: ({ model, replacement, lastDay }) => `OpenAI switches off ${model} on ${formatDay(lastDay)}. From that day Mirrorial uses ${replacement}.`,
    action: 'Switch now',
  },
  retired: {
    text: ({ model, replacement, lastDay }) => `OpenAI switched off ${model} on ${formatDay(lastDay)}. Mirrorial uses ${replacement} instead.`,
    action: 'Save this choice',
  },
  not_found: {
    text: ({ model, replacement }) => `OpenAI does not offer ${model} for this API key. Mirrorial uses ${replacement} instead.`,
    action: 'Save this choice',
  },
};

// Says when the saved model is switched off or about to be. The button saves only the model, so other changes
// on the page that are not saved yet stay as they are.
export const ModelNotice = ({ llmConfig, onSwitched }) => {
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    axios.get(`${API_BASE}/llm/notice`)
      .then((response) => {
        if (!cancelled) {
          setNotice(response.data);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const kind = NOTICES[notice?.state];
  // The notice is about the saved model. It has nothing to say about another one picked on the page.
  if (!kind || llmConfig.provider !== 'openai' || llmConfig.model !== notice.model) {
    return null;
  }

  const switchModel = async () => {
    setSaving(true);
    setError('');
    try {
      const { data: saved } = await axios.get(`${API_BASE}/config`);
      saved.services.llm.model = notice.replacement;
      await axios.post(`${API_BASE}/config`, saved);
      onSwitched(notice.replacement);
    } catch (requestError) {
      setError(requestError.response?.data?.details || 'The model could not be saved. Is the Mirrorial backend reachable?');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100 md:flex-row md:items-center md:justify-between">
      <div>
        {kind.text(notice)}
        {error && <div className="mt-1 text-xs text-amber-300">{error}</div>}
      </div>
      <button
        type="button"
        onClick={switchModel}
        disabled={saving}
        className="shrink-0 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:opacity-50"
      >
        {saving ? 'Saving…' : kind.action}
      </button>
    </div>
  );
};
