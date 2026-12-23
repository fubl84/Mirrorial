/* eslint-disable no-restricted-syntax, react/jsx-no-literals -- words from before the new admin */
import { useCallback, useState } from 'react';
import axios from 'axios';
import { RefreshCcw } from 'lucide-react';
import { API_BASE } from '../../api';
import { Panel, Problem } from '../../ui/Panel';
import { useLoaded } from '../../ui/useLoaded';
import { BUTTON_CLASS } from '../../ui/styles';
import { Connection } from './Connection';
import { ThingPicker } from './ThingPicker';
import { TileList } from './TileList';
import { tokenState } from './things.js';
import { addTile, withTiles } from './tiles.js';

const summaryOf = (enabled, url, { data, problem, loading }) => {
  if (!enabled) return 'Switched off';
  if (loading) return 'Connecting…';
  if (problem) return `No connection to ${url}`;
  return data ? `Connected to ${url}` : 'Not set up yet';
};

// Home Assistant: the connection, the tiles on the mirror and everything that can become one.
//   settings  moduleSettings.home_assistant as it is on this page
//   saved     the same as the mirror has it
//   font      the one that the mirror writes with
//   onChange  (settings => settings) -> void
export const HomeAssistant = ({ settings, saved, font, onChange }) => {
  const { url, token } = settings;
  const isReady = Boolean(url) && tokenState(saved, settings) !== 'missing';
  // What Home Assistant is asked with. Not what stands in the fields, that changes with every key.
  const [asked, setAsked] = useState(isReady ? { url, token } : null);
  const [startsOpen] = useState(!isReady);
  const load = useCallback(async () => asked && (await axios.post(`${API_BASE}/ha/entities/discover`, asked)).data.entities, [asked]);
  const home = useLoaded(load);
  const { data, problem, loading } = home;
  const ask = () => setAsked({ url, token });
  const things = data && new Map(data.map((thing) => [thing.id, thing]));
  const { entityCards: tiles } = settings;
  const changeTiles = (change) => onChange((current) => withTiles(current, change(current.entityCards)));

  const missing = ({ entityId }) => {
    if (loading && !things) return 'Asking Home Assistant…';
    if (!things) return 'No connection';
    return things.has(entityId) ? 'Not available' : 'Not in Home Assistant';
  };

  return (
    <div className="space-y-4" style={{ '--mirror-font': `"${font}"` }}>
      <Panel title="Connection" summary={summaryOf(settings.enabled, asked?.url, home)} startsOpen={startsOpen}>
        <Connection settings={settings} saved={saved} isAsking={loading} onChange={onChange} onConnect={ask} />
      </Panel>
      {problem && <Problem text={problem} onRetry={ask} />}
      <Panel title="Tiles on the mirror" help="This is how they look on the mirror, with their present values. They stand there in this order, from left to right and from top to bottom. When there is not enough room, the mirror moves some of them so that more fit.">
        {!settings.enabled && <p className="text-sm text-amber-300">Home Assistant is switched off under Connection, so the mirror shows none of them.</p>}
        <TileList tiles={tiles} things={things} missing={missing} onChange={changeTiles} />
        {things && tiles.length > 0 && (
          <button type="button" onClick={ask} className={`flex items-center gap-2 ${BUTTON_CLASS}`}><RefreshCcw size={16} aria-hidden /> {loading ? 'Reading the values…' : 'Read the values again'}</button>
        )}
      </Panel>
      <Panel title="Add a tile">
        {data
          ? <ThingPicker things={data} chosenIds={tiles.map(({ entityId }) => entityId)} onAdd={(thing) => changeTiles((current) => addTile(current, thing))} />
          : <p className="text-sm text-slate-300">{loading ? 'Asking Home Assistant…' : 'Everything that Home Assistant knows is listed here as soon as it is connected.'}</p>}
      </Panel>
    </div>
  );
};
