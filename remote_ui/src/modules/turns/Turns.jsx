import { useState } from 'react';
import { settings, useSettings } from '../../settings/index.js';
import { getAt } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { AddButton, Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { IconTile } from '../../ui/Lead.jsx';
import { List, Row } from '../../ui/List.jsx';
import { PlaceContext } from '../../ui/place.js';
import { Sheet } from '../../ui/Sheet.jsx';
import { ChoiceField, NumberField } from '../../ui/fields.jsx';
import { Beside } from '../Beside.jsx';
import { Offer, OffersTitle } from '../Offer.jsx';
import { SortableThings } from '../SortableThings.jsx';
import { Fields, Inside } from '../forms.jsx';
import { MODULES, iconOf } from '../index.js';
import { MOST_PAGES, addNewPage, addPage, putBack, setUpBefore, takeOut, typesForPages } from './turns.js';

const useParts = () => {
  const { draft, saved } = useSettings();
  const texts = useTexts();
  const partOf = (id) => draft.modules[id] ?? saved.modules[id];
  return { partOf, nameOf: (id) => texts.modules.types[partOf(id)?.type] ?? '', summaryOf: (id) => MODULES[partOf(id)?.type]?.summary(partOf(id).config, texts) };
};

const Page = ({ id, name, summary, type, order, onRemove }) => {
  const { modules: { turns: words } } = useTexts();
  return (
    <List>
      <Row id={id} lead={<IconTile icon={iconOf(type)} />} title={name} sub={summary}>
        <Fields {...{ name, order, onRemove }}>
          <div><Button to={`mirror/${id}`}>{words.settings}</Button></div>
        </Fields>
      </Row>
    </List>
  );
};

const NewPage = ({ turningId, onClose }) => {
  const { shell, modules: { types, about, turns: words } } = useTexts();
  const { draft, moduleTypes } = useSettings();
  const { nameOf, partOf, summaryOf } = useParts();
  const before = setUpBefore(draft);
  const add = (change, name) => {
    settings.change(change);
    announce(shell.changes.added(name));
    onClose();
  };
  return (
    <Sheet title={words.add} onClose={onClose} footer={<Button kind="quiet" onClick={onClose}>{shell.cancel}</Button>}>
      {before.length > 0 && (
        <div>
          <OffersTitle>{words.before}</OffersTitle>
          <ul className="divide-y divide-line">{before.map((id) => <Offer key={id} type={partOf(id).type} title={nameOf(id)} sub={summaryOf(id)} onClick={() => add((tree) => addPage(tree, turningId, id), nameOf(id))} />)}</ul>
        </div>
      )}
      <div>
        {before.length > 0 && <OffersTitle>{words.fresh}</OffersTitle>}
        <ul className="divide-y divide-line">
          {typesForPages(moduleTypes).filter((type) => MODULES[type]).map((type) => <Offer key={type} type={type} title={types[type]} sub={about[type]} onClick={() => add((tree) => addNewPage(tree, turningId, type, moduleTypes), types[type])} />)}
        </ul>
      </div>
    </Sheet>
  );
};

export const TurnsPage = ({ id, path }) => {
  const { modules: { turns: words } } = useTexts();
  const { draft, saved, moduleTypes } = useSettings();
  const { nameOf, partOf, summaryOf } = useParts();
  const [isAdding, setIsAdding] = useState(false);
  const pages = `${path}/pages`;
  const count = getAt(draft, pages).length;
  const isFull = count >= MOST_PAGES;
  return (
    <Beside id={id}>
      <Card title={words.title} help={count === MOST_PAGES ? words.most(MOST_PAGES) : undefined} action={!isFull && <AddButton what={words.slide} onClick={() => setIsAdding(true)} />}>
        {count === 0 && <p className="text-soft">{words.none}</p>}
        {/* Each part has an address of its own, "#/mirror/rotator_weather_1". Its settings are there. */}
        <PlaceContext.Provider value="mirror">
          <SortableThings
            path={pages}
            label={words.title}
            nameOf={(page) => nameOf(page.id)}
            error={count > MOST_PAGES ? words.tooMany(count, MOST_PAGES) : undefined} // two devices can add one each
            takeOut={(tree, page) => takeOut(tree, id, page, moduleTypes)}
            keep={(tree, page) => putBack(tree, saved, id, page)}
          >
            {(page, order, onRemove) => <Page id={page.id} type={partOf(page.id).type} name={nameOf(page.id)} summary={summaryOf(page.id)} {...{ order, onRemove }} />}
          </SortableThings>
        </PlaceContext.Provider>
      </Card>
      <Card title={words.look}>
        <div className="grid gap-4">
          <NumberField path={`${path}/rotationSeconds`} min={3} max={120} unit={words.seconds} />
          <ChoiceField path={`${path}/animation`} />
        </div>
      </Card>
      {isAdding && <NewPage turningId={id} onClose={() => setIsAdding(false)} />}
    </Beside>
  );
};

export const TurnsForm = ({ path }) => {
  const { modules: { turns: words } } = useTexts();
  const { draft } = useSettings();
  const { nameOf } = useParts();
  return <Inside names={getAt(draft, `${path}/pages`).map((page) => nameOf(page.id))} none={words.none} />;
};
