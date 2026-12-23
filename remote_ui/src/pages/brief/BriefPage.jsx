import { useTexts } from '../../texts/index.js';
import { Page } from '../../ui/Page.jsx';

export const BriefPage = () => {
  const { brief: texts } = useTexts();
  return <Page address="brief" title={texts.title} sub={texts.sub} />;
};
