import { useTexts } from '../../texts/index.js';
import { Page } from '../../ui/Page.jsx';

export const HomePage = () => {
  const { home: texts } = useTexts();
  return <Page address="home" title={texts.title} sub={texts.sub} />;
};
