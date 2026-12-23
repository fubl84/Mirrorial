import { useState } from 'react';
import { Plus } from 'lucide-react';
import { settings, useSettings } from '../../settings/index.js';
import { getAt } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { IconTile } from '../../ui/Lead.jsx';
import { List, Row } from '../../ui/List.jsx';
import { PlaceContext } from '../../ui/place.js';
import { Sheet } from '../../ui/Sheet.jsx';
import { MoveButtons } from '../../ui/SortableList.jsx';
import { ChoiceField, NumberField } from '../../ui/fields.jsx';
import { Beside } from '../Beside.jsx';
import { SortableThings } from '../SortableThings.jsx';
import { Fields, Inside } from '../forms.jsx';
import { iconOf } from '../icons.js';
import { MODULES } from '../index.js';
import { MOST_PAGES, addNewPage, addPage, putBack, setUpBefore, takeOut, typesForPages } from './turns.js';

const useParts = () => {
  const { draft, saved } = useSettings();
  const texts = useTexts();
  const partOf = (id) => draft.modules[id] ?? saved.modules[id];
  return { partOf, nameOf: (id) => texts.modules.types[partOf(id)?.type] ?? '', summaryOf: (id) => MODULES[partOf(id)?.type]?.summary(partOf(id).config, texts) };
};

const Page = ({ id, name, summary, type, order, onRemove }) => {
  const { shell, modules: { turns: words } } = useTexts();
  return (
    <List>
      <Row id={id} lead={<IconTile icon={iconOf(type)} />} title={name} sub={summary}>
        <Fields isBesideGrip={order.count > 1}>
          <div><Button to={`mirror/${id}`}>{words.settings}</Button></div>
          <div className="flex flex-wrap justify-between gap-2">
            {order.count > 1 ? <MoveButtons {...order} /> : <span />}
            <Button kind="danger" onClick={onRemove}>{shell.remove}</Button>
          </div>
        </Fields>
      </Row>
    </List>
  );
};

const Choice = ({ icon, name, sub, onClick }) => (
  <button type="button" onClick={onClick} className="flex min-h-[58px] w-full items-center gap-3.5 rounded-control border border-control px-3 py-2 text-left hover:bg-raised">
    <IconTile icon={icon} />
    <span className="min-w-0"><span className="block font-semibold">{name}</span>{sub && <span className="block text-small text-soft">{sub}</span>}</span>
  </button>
);

const NewPage = ({ turningId, onClose }) => {
  const { shell, modules: { types, turns: words } } = useTexts();
  const { draft, moduleTypes } = useSettings();
  const { nameOf, partOf, summaryOf } = useParts();
  const before = setUpBefore(draft);
  const add = (change, name) => {
    settings.change(change);
    announce(shell.changes.added(name));
    onClose();
  };
  const heading = 'mb-2 text-small font-semibold text-soft';
  return (
    <Sheet title={words.add} onClose={onClose} footer={<Button kind="quiet" onClick={onClose}>{shell.cancel}</Button>}>
      {before.length > 0 && (
        <div>
          <h3 className={heading}>{words.before}</h3>
          <div className="grid gap-2">{before.map((id) => <Choice key={id} icon={iconOf(partOf(id).type)} name={nameOf(id)} sub={summaryOf(id)} onClick={() => add((tree) => addPage(tree, turningId, id), nameOf(id))} />)}</div>
        </div>
      )}
      <div>
        {before.length > 0 && <h3 className={heading}>{words.fresh}</h3>}
        <div className="grid gap-2 sm:grid-cols-2">
          {typesForPages(moduleTypes).filter((type) => MODULES[type]).map((type) => <Choice key={type} icon={iconOf(type)} name={types[type]} onClick={() => add((tree) => addNewPage(tree, turningId, type, moduleTypes), types[type])} />)}
        </div>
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
      <Card title={words.title} help={count === MOST_PAGES ? words.most(MOST_PAGES) : undefined} action={!isFull && <Button icon={Plus} onClick={() => setIsAdding(true)}>{words.add}</Button>}>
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
