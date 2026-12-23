import { WhereToken } from '../../app/WhereToken.jsx';
import { useTexts } from '../../texts/index.js';
import { ActionProblem } from '../../ui/Panel.jsx';
import { SecretInput } from '../../ui/SecretInput.jsx';
import { isAboutCode, reasonOf } from './backupFile.js';

// The access token, once more. What was wrong with it stands at the field.
export const CodeField = ({ help, value, onChange, error, ...input }) => {
  const { system: { backup: texts } } = useTexts();
  return (
    <>
      <SecretInput {...input} label={texts.token} help={help} value={value} onChange={onChange} error={isAboutCode(error) ? reasonOf(error, texts) : undefined} />
      <WhereToken />
    </>
  );
};

// Everything else that can go wrong with a backup file.
export const FileProblem = ({ error }) => {
  const { system: { backup: texts } } = useTexts();
  return error && !isAboutCode(error) ? <ActionProblem text={reasonOf(error, texts)} /> : null;
};
