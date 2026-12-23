import { route } from '../../src/app/route.js';
import { iconOf } from '../../src/modules/icons.js';
import { MODULES } from '../../src/modules/index.js';
import { useStore } from '../../src/settings/createStore.js';
import { useSettings } from '../../src/settings/index.js';
import { pathTo } from '../../src/settings/paths.js';
import { useTexts } from '../../src/texts/index.js';
import { Card } from '../../src/ui/Card.jsx';
import { List, Row } from '../../src/ui/List.jsx';
import { IconTile } from '../../src/ui/Lead.jsx';
import { Page } from '../../src/ui/Page.jsx';

// "#/mirror/<id>" with what src/modules/ has for the part and nothing else, so that these tests do not wait for the page with the
// picture. "#/mirror" is a list of all parts.
export const ModulePage = () => {
  const { address } = useStore(route);
  const { draft } = useSettings();
  const texts = useTexts();
  const id = address.split('/')[1];
  if (!draft.modules[id]) {
    return (
      <Page address="mirror" title={texts.mirror.title} sub={texts.mirror.sub}>
        <Card>
          <List>
            {Object.entries(draft.modules).map(([each, { type, config }]) => (
              <Row key={each} id={each} lead={<IconTile icon={iconOf(type)} />} title={texts.modules.types[type]} sub={MODULES[type].summary(config, texts)} to={`mirror/${each}`} />
            ))}
          </List>
        </Card>
      </Page>
    );
  }
  const { type } = draft.modules[id];
  const { Form, Details } = MODULES[type];
  const path = `${pathTo('modules', id)}/config`;
  return (
    <Page key={id} address={`mirror/${id}`} title={texts.modules.types[type]} sub={texts.modules.sub[type]} back={{ to: 'mirror', label: texts.mirror.title }}>
      {Details ? <Details id={id} path={path} /> : <Card><Form id={id} path={path} /></Card>}
    </Page>
  );
};
