import { DataFrom } from '../../pages/connections/Service.jsx';
import { useTexts } from '../../texts/index.js';
import { FieldGroup } from '../../ui/Field.jsx';
import { SwitchField } from '../../ui/fields.jsx';
import { chipClass } from '../../ui/styles.js';
import { useField } from '../../ui/useField.js';

const PollenField = ({ path }) => {
  const { modules: { air: texts } } = useTexts();
  const field = useField({ path: `${path}/pollen`, help: texts.pollenHelp });
  const { value: chosen, set } = field;
  return (
    <FieldGroup field={field}>
      <div className="flex flex-wrap gap-2">
        {Object.keys(chosen).map((kind) => (
          <button key={kind} type="button" aria-pressed={chosen[kind]} onClick={() => set({ ...chosen, [kind]: !chosen[kind] })} className={chipClass(chosen[kind])}>{texts.kinds[kind] ?? kind}</button>
        ))}
      </div>
    </FieldGroup>
  );
};

export const AirForm = ({ path }) => {
  const { modules: { air: texts } } = useTexts();
  return (
    <div className="grid gap-4">
      <p className="text-soft">{texts.text}</p>
      <PollenField path={path} />
      <SwitchField path={`${path}/uv`} />
      <SwitchField path={`${path}/air`} />
      <div>
        <DataFrom id="open-meteo" />
        <DataFrom id="cams" />
      </div>
    </div>
  );
};
