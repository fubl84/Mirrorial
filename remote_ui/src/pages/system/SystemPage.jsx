import { api } from '../../app/api.js';
import { mirror } from '../../app/mirror.js';
import { useStore } from '../../settings/createStore.js';
import { useTexts } from '../../texts/index.js';
import { Block } from '../../ui/Block.jsx';
import { Card, Columns, Stack } from '../../ui/Card.jsx';
import { Page } from '../../ui/Page.jsx';
import { useLoaded } from '../../ui/useLoaded.js';
import { Backup } from './Backup.jsx';
import { EarlierStates } from './EarlierStates.jsx';
import { LanguageAndTime } from './LanguageAndTime.jsx';
import { OldCopies } from './OldCopies.jsx';
import { Phone } from './Phone.jsx';
import { Pin } from './Pin.jsx';
import { Power } from './Power.jsx';

const askDevice = () => api.get('/system/capabilities', { isByItself: true });

// A mirror that somebody runs from the code does not know all of them.
const Version = () => {
  const { system: { version: texts } } = useTexts();
  const { name, backend, admin, display } = useStore(mirror).answer?.versions ?? {};
  if (!name) return null;
  const parts = [backend, admin, display];
  const words = (!parts.every(Boolean) && texts.alone) || (new Set(parts).size > 1 ? texts.apart : texts.together);
  return <p className={`border-t border-line pt-3 text-small ${words === texts.apart ? 'text-amber' : 'text-soft'}`}>{words(name)}</p>;
};

export const SystemPage = () => {
  const { system } = useTexts();
  const { data: device } = useLoaded(askDevice);
  return (
    <Page address="system" title={system.title} sub={system.sub}>
      <Columns>
        <Stack>
          <LanguageAndTime device={device} />
          <Block id="power"><Power device={device} /></Block>
        </Stack>
        <Stack>
          <Block id="earlier"><EarlierStates /></Block>
          <Block id="backup"><Backup /></Block>
          <OldCopies />
          <Block id="pin"><Pin /></Block>
          <Card>
            <Phone />
            <Version />
          </Card>
        </Stack>
      </Columns>
    </Page>
  );
};
