import { useTexts } from '../../texts/index.js';
import { Page } from '../../ui/Page.jsx';

export const ConnectionsPage = () => {
  const { connections: texts } = useTexts();
  return <Page address="connections" title={texts.title} sub={texts.sub} />;
};
