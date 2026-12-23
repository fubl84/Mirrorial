import { FieldGroup } from './Field.jsx';
import { Avatar } from './Lead.jsx';
import { chipClass } from './styles.js';
import { useField } from './useField.js';

const Chip = ({ isOn, onClick, children }) => <button type="button" aria-pressed={isOn} onClick={onClick} className={`${chipClass(isOn)} max-w-full`}>{children}</button>;

// Whose something is, or whom it is about: one or more people, or one of the other answers.
//   people    [{ id, name }]
//   others    [[id, text]], for example "Everybody". Each stands alone
//   value     { people: [id], other: id or '' }
//   onChange  (value) -> void
//   path      where "Not saved" and an error come from, when it is a setting
export const PeopleField = ({ people, others = [], ...props }) => {
  const field = useField(props);
  const { value, set } = field;
  const toggle = (id) => {
    const next = value.people.includes(id) ? value.people.filter((each) => each !== id) : [...value.people, id];
    set({ people: next, other: next.length ? '' : value.other });
  };
  return (
    <FieldGroup field={field}>
      <div className="flex flex-wrap gap-2">
        {people.map(({ id, name }, place) => <Chip key={id} isOn={value.people.includes(id)} onClick={() => toggle(id)}><Avatar name={name} place={place} isSmall /><span className="min-w-0 [overflow-wrap:anywhere]">{name}</span></Chip>)}
        {others.map(([id, text]) => <Chip key={id} isOn={value.other === id} onClick={() => set({ people: [], other: id })}>{text}</Chip>)}
      </div>
    </FieldGroup>
  );
};
