import { useTexts } from '../../texts/index.js';
import { Page } from '../../ui/Page.jsx';

export const MirrorPage = () => {
  const { mirror: texts } = useTexts();
  return <Page address="mirror" title={texts.title} sub={texts.sub} />;
};
