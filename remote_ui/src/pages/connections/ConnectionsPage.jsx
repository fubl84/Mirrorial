import { useTexts } from '../../texts/index.js';
import { Stack } from '../../ui/Card.jsx';
import { Page } from '../../ui/Page.jsx';
import { Accounts } from './Accounts.jsx';
import { Ways } from './Ways.jsx';
import { FreeServices, WeatherAndAi } from './WeatherAndAi.jsx';
import { useFreshState } from './useConnection.js';

export const ConnectionsPage = () => {
  const { connections: texts } = useTexts();
  useFreshState();
  return (
    <Page address="connections" title={texts.title} sub={texts.sub}>
      <div className="grid min-w-0 items-start gap-3.5 md:gap-[22px] xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Ways />
        <Stack>
          <Accounts />
          <WeatherAndAi />
          <FreeServices />
        </Stack>
      </div>
    </Page>
  );
};
