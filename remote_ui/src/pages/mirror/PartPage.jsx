import { useEffect } from 'react';
import { MODULES } from '../../modules/index.js';
import { pathTo } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { Page } from '../../ui/Page.jsx';
import { designer, useDesigner } from './actions.js';

// A part whose settings need room: "#/mirror/ha_1". Its page is `Details` of modules/index.js, with the picture of this part.
export const PartPage = ({ id }) => {
  const { nameOf, typeOf, texts } = useDesigner();
  const { modules } = useTexts();
  const { Details } = MODULES[typeOf(id)];
  // The way back leads to the same part on the picture.
  useEffect(() => designer.set({ open: { what: 'part', id, tool: null }, note: '' }), [id]);
  return (
    <Page address={`mirror/${id}`} title={nameOf(id)} sub={modules.sub?.[typeOf(id)]} back={{ to: 'mirror', label: texts.title }}>
      <Details key={id} id={id} path={pathTo('modules', id, 'config')} />
    </Page>
  );
};
