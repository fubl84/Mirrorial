import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { List, More, Row } from '../../ui/List.jsx';
import { Problem } from '../../ui/Panel.jsx';
import { isOfPerson, nextOf } from './rules.js';
import { useBrief } from './useBrief.js';

const Rule = ({ rule, next }) => {
  const { brief: { rules: t } } = useTexts();
  const { words } = useBrief();
  return <Row to={`brief/${rule.id}`} title={words.titleOf(rule.match)} sub={[words.effects(rule) || t.nothing, words.nextOf(rule, next)].filter(Boolean).join(' ')} />;
};

// Everything that the family has said about entries. What counts soon stands first, the rest is folded away.
export const Rules = () => {
  const { shell, brief: { rules: t, settings } } = useTexts();
  const { rules: { data, problem, loading, reload }, events, openSheet } = useBrief();
  // Every rule with every entry: too much for each press of a switch on this page.
  const all = useMemo(() => (data ?? []).filter((rule) => !isOfPerson(rule)).map((rule) => ({ rule, next: nextOf(rule, events) })), [data, events]);
  const inUse = all.filter(({ rule, next }) => rule.enabled && next).sort((a, b) => Date.parse(a.next.start) - Date.parse(b.next.start));
  const others = all.filter((each) => !inUse.includes(each));
  const listOf = (items) => <List label={settings.rules}>{items.map((each) => <Rule key={each.rule.id} {...each} />)}</List>;
  return (
    <Card title={settings.rules} action={<Button icon={Plus} aria-label={t.addRule} onClick={() => openSheet({ kind: 'add' })}>{shell.add}</Button>}>
      {problem && <Problem text={problem} onRetry={reload} />}
      {!data && loading && <p className="text-small text-soft">{t.reading}</p>}
      {data && all.length === 0 && <p className="text-small text-soft">{t.none}</p>}
      {inUse.length > 0 && listOf(inUse)}
      {others.length > 0 && <More label={t.others(others.length)}>{listOf(others)}</More>}
    </Card>
  );
};
