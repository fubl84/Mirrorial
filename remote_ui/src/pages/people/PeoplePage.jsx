import { useTexts } from '../../texts/index.js';
import { Page } from '../../ui/Page.jsx';

export const PeoplePage = () => {
  const { people: texts } = useTexts();
  return <Page address="people" title={texts.title} sub={texts.sub} />;
};
