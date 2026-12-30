import { api } from '../../app/api.js';
import { useTexts } from '../../texts/index.js';
import { Block } from '../../ui/Block.jsx';
import { Card, Columns, Stack } from '../../ui/Card.jsx';
import { Page } from '../../ui/Page.jsx';
import { useLoaded } from '../../ui/useLoaded.js';
import { Backup } from './Backup.jsx';
import { EarlierStates } from './EarlierStates.jsx';
import { LanguageAndTime } from './LanguageAndTime.jsx';
import { OldCopies } from './OldCopies.jsx';
import { Outside } from './Outside.jsx';
import { Phone } from './Phone.jsx';
import { Pin } from './Pin.jsx';
import { Power } from './Power.jsx';
import { Updates } from './Updates.jsx';

const askDevice = () => api.get('/system/capabilities', { isByItself: true });

export const SystemPage = () => {
  const { system } = useTexts();
  const { data: device } = useLoaded(askDevice);
  return (
    <Page address="system" title={system.title} sub={system.sub}>
      <Columns>
        <Stack>
          <LanguageAndTime device={device} />
          {/* Above what grows when the mirror answers, so that a link to it still leads there then. */}
          <Block id="updates"><Updates /></Block>
          <Block id="power"><Power device={device} /></Block>
        </Stack>
        <Stack>
          <Block id="earlier"><EarlierStates /></Block>
          <Block id="backup"><Backup /></Block>
          <OldCopies />
          <Block id="pin"><Pin /></Block>
          <Card><Phone /></Card>
          <Block id="outside"><Outside /></Block>
        </Stack>
      </Columns>
    </Page>
  );
};
