import { Bike, Map, Plane, TrainFront } from 'lucide-react';
import { settings, useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { Card } from '../../ui/Card.jsx';
import { List, More } from '../../ui/List.jsx';
import { SelectField, SwitchField } from '../../ui/fields.jsx';
import { DataFrom, Key, Service, TestNow } from './Service.jsx';
import { useConnection } from './useConnection.js';
import { INTERVALS, costOf } from './cost.js';

const TRAVEL = '/services/travel';

// How often the ways are asked for, and what that costs.
const WaysEvery = () => {
  const { connections: { googleRoutes: t }, format } = useTexts();
  const { draft } = useSettings();
  const { googleRoutesEnabled, refreshMinutes } = draft.services.travel;
  const intervals = [...new Set([...INTERVALS, refreshMinutes])].sort((a, b) => a - b);
  const { ways, questions, dollars } = costOf(draft);
  const cost = ways ? t.cost({ ways, questions: format.number(questions), dollars: dollars ? format.number(dollars) : '' }) : t.noWays;
  return (
    <div>
      <SelectField path={`${TRAVEL}/refreshMinutes`} options={intervals.map((count) => [count, t.minutes(count)])} help={googleRoutesEnabled ? cost : t.notUsed} />
      <More label={t.pricesTitle}><p className="text-small text-soft">{t.prices}</p></More>
    </div>
  );
};

const GoogleRoutes = () => {
  const { connections: { names, googleRoutes: t } } = useTexts();
  const connection = useConnection('googleRoutes');
  const path = `${TRAVEL}/googleRoutesEnabled`;
  return (
    <Service id="googleRoutes" icon={Map}>
      <Key name="routes.google" service={names.googleRoutes} connection={connection} onFirst={() => settings.set(path, true)} />
      <SwitchField path={path} />
      <SwitchField path={`${TRAVEL}/googleRoutesForAllModes`} help={t.allWaysHelp} />
      <WaysEvery />
      <TestNow id="googleRoutes" name={names.googleRoutes} />
      <DataFrom id="googleRoutes" />
    </Service>
  );
};

// These two are not on or off in the settings: the service itself is chosen, or none.
const UseSwitch = ({ setting, service, help }) => {
  const { draft } = useSettings();
  const path = `${TRAVEL}/${setting}`;
  return <SwitchField path={path} help={help} value={draft.services.travel[setting] === service} onChange={(isOn) => settings.set(path, isOn ? service : 'none')} />;
};

const OpenRouteService = () => {
  const { connections: { names, openRouteService: t } } = useTexts();
  const connection = useConnection('openRouteService');
  return (
    <Service id="openRouteService" icon={Bike}>
      <Key name="routes.openrouteservice" service={names.openRouteService} connection={connection} fields={['address']} onFirst={() => settings.set(`${TRAVEL}/routingProvider`, 'openrouteservice')} />
      <UseSwitch setting="routingProvider" service="openrouteservice" help={t.useHelp} />
      <TestNow id="openRouteService" name={names.openRouteService} />
      <DataFrom id="openRouteService" />
    </Service>
  );
};

const AviationStack = () => {
  const { connections: { names, aviationStack: t } } = useTexts();
  const connection = useConnection('aviationStack');
  return (
    <Service id="aviationStack" icon={Plane}>
      <Key name="flights.aviationstack" service={names.aviationStack} connection={connection} onFirst={() => settings.set(`${TRAVEL}/transportProvider`, 'aviationstack')} />
      <UseSwitch setting="transportProvider" service="aviationstack" help={t.useHelp} />
      <TestNow id="aviationStack" name={names.aviationStack} />
      <DataFrom id="aviationStack" />
    </Service>
  );
};

// A service without a key and without a setting.
export const FreeService = ({ id, icon }) => {
  const { connections: t } = useTexts();
  return (
    <Service id={id} icon={icon}>
      <p className="text-small text-soft">{t[id]}</p>
      <TestNow id={id} name={t.names[id]} />
      <DataFrom id={id} />
    </Service>
  );
};

export const Ways = () => {
  const { connections: { cards } } = useTexts();
  return (
    <Card title={cards.ways}>
      <List label={cards.ways}>
        <GoogleRoutes />
        <OpenRouteService />
        <FreeService id="transitous" icon={TrainFront} />
        <AviationStack />
      </List>
    </Card>
  );
};
