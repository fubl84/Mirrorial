import { ShieldCheck } from 'lucide-react';
import { OpenLink } from '../../modules/Beside.jsx';
import { useSetting, useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { NotSaved } from '../../ui/Field.jsx';
import { ChoiceField, SwitchField } from '../../ui/fields.jsx';
import { IconTile } from '../../ui/Lead.jsx';
import { BUTTON_CLASS } from '../../ui/styles.js';

const [USE_AI, MAY_LEAVE] = ['/services/llm/enabled', '/services/llm/privacyMode'];

// What the AI and the services out in the internet get to see. Folded, it says how things are.
export const Privacy = () => {
  const { brief: { privacy: t } } = useTexts();
  const [ai, leaves] = [useSetting(USE_AI), useSetting(MAY_LEAVE)];
  const isChanged = ai.isChanged || leaves.isChanged;
  const { draft: { services: { llm: { provider } } }, secrets } = useSettings();
  // A server of your own may need none.
  const lacksKey = provider !== 'custom' && !secrets[`ai.${provider}`];
  const howItIs = () => {
    if (leaves.value === 'local-only') return t.aiGets[leaves.value];
    if (!ai.value) return t.aiOff;
    return lacksKey ? t.noKey : t.aiGets[leaves.value];
  };
  return (
    <details className="group rounded-card border border-line bg-card p-4 md:px-[22px] md:py-5">
      <summary className="flex cursor-pointer flex-wrap items-center gap-3.5 rounded-lg">
        <IconTile icon={ShieldCheck} />
        <span className="min-w-0 flex-1 basis-36">
          <h2 className="text-title font-bold leading-snug">{t.title}</h2>
          <span className="block text-small text-soft">{howItIs()}</span>
          {isChanged && <span className="group-open:hidden"><NotSaved /></span>}
        </span>
        <span className={`${BUTTON_CLASS} group-open:hidden`}>{t.change}</span>
        <span className={`${BUTTON_CLASS} hidden group-open:inline-flex`}>{t.close}</span>
      </summary>
      <div className="mt-4 grid grid-cols-1 gap-4">
        <SwitchField path={USE_AI} help={t.useAiHelp} />
        <ChoiceField path={MAY_LEAVE} asButtons help={t.means[leaves.value]} />
        <p className="text-small text-soft">{t.work}</p>
        <div className="-mt-3 flex flex-wrap gap-x-5"><OpenLink to="people">{t.toCalendars}</OpenLink><OpenLink to="connections/ai">{t.whichAi}</OpenLink></div>
      </div>
    </details>
  );
};
