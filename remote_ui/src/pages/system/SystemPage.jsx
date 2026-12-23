import { useTexts } from '../../texts/index.js';
import { Page } from '../../ui/Page.jsx';

export const SystemPage = () => {
  const { system: texts } = useTexts();
  return <Page address="system" title={texts.title} sub={texts.sub} />;
};
