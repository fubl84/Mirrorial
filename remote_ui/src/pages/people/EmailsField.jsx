import { useSetting } from '../../settings/index.js';
import { WordsField } from '../../ui/fields.jsx';

// Addresses with commas between them. The mirror compares them in small letters.
export const EmailsField = ({ path, help }) => {
  const { value, set } = useSetting(path);
  return <WordsField path={path} help={help} value={value} onChange={(emails) => set(emails.map((email) => email.toLowerCase()))} inputMode="email" autoCapitalize="none" />;
};
