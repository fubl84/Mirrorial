import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from './api';
import { problemOf } from './pages/brief/briefApi';
import { isSame, mergeChanges } from './settings/merge';
import { useDraft } from './useDraft';

const without = (object, ...keys) => Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)));
// The settings of a module stand in moduleSettings, the layout only repeats them.
const placed = ({ config, ...module }) => ({ ...module, inside: config?.modules?.map(({ id, type }) => [id, type]) });
const layoutOf = (layout) => ({ ...layout, modules: layout.modules.map(placed) });

// The parts of the page, for the line that says what is not saved yet.
const PARTS = {
  'Daily brief': ({ config: { services, moduleSettings }, household }) => [
    services.context, services.llm, moduleSettings.daily_brief, household.calendarRoles, household.members.flatMap(({ id, calendarIds }) => calendarIds.map((calendarId) => `${id} ${calendarId}`)).sort(),
  ],
  Household: ({ household }) => [without(household, 'calendarRoles', 'members'), household.members.map((member) => without(member, 'calendarIds'))],
  System: ({ config }) => config.system,
  Celebrations: ({ config }) => config.festive,
  Layout: ({ config }) => Object.values(config.gridLayouts).map(layoutOf),
  Styling: ({ config }) => config.theme,
  Integrations: ({ config: { services, moduleSettings }, sources }) => [without(services, 'context', 'llm'), without(moduleSettings, 'daily_brief'), sources],
};

// All settings: as the mirror has them, and as they are on this page. They are changed in many places and saved in one.
//   toDraft  (config of the backend) -> the config of this page
export const useSettings = (toDraft) => {
  const config = useDraft(null);
  const household = useDraft(null);
  const sources = useDraft(null); // the calendar links and accounts
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveProblem, setSaveProblem] = useState('');
  const [revision, setRevision] = useState(0); // counts what can change the card
  const refreshBrief = useCallback(() => setRevision((count) => count + 1), []);
  const { adopt: adoptConfig } = config;
  const { adopt: adoptHousehold } = household;
  const { adopt: adoptSources } = sources;

  // The answers to a GET and to a POST hold the same thing, only wrapped differently.
  const readConfig = useCallback((data) => toDraft(data.config ?? data), [toDraft]);
  const readHousehold = useCallback((data) => data.household ?? data, []);
  const readSources = useCallback((data) => data.sources, []);

  // Reads what the mirror has now. What was changed on this page stays.
  const load = useCallback(async () => {
    try {
      const [newConfig, newHousehold, newSources] = await Promise.all(['/config', '/household', '/calendar-sources'].map((path) => axios.get(`${API_BASE}${path}`)));
      adoptConfig(readConfig(newConfig.data));
      adoptHousehold(readHousehold(newHousehold.data));
      adoptSources(readSources(newSources.data));
      refreshBrief();
      setProblem('');
    } catch (error) {
      setProblem(problemOf(error));
    }
  }, [adoptConfig, adoptHousehold, adoptSources, readConfig, readHousehold, readSources, refreshBrief]);

  // Another tab or another person may have changed something while this one was not looked at.
  useEffect(() => {
    load();
    const onLook = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onLook);
    return () => document.removeEventListener('visibilitychange', onLook);
  }, [load]);

  // The answers to the brief are saved at once, by their own routes. A later save of this page must not write what was
  // there before.
  const adoptAnswer = useCallback(({ eventHintRules, household: stored }) => {
    if (eventHintRules) {
      adoptConfig((saved) => ({ ...saved, services: { ...saved.services, context: { ...saved.services.context, eventHintRules } } }));
    }
    if (stored) adoptHousehold(stored);
    refreshBrief();
  }, [adoptConfig, adoptHousehold, refreshBrief]);

  const forms = [
    { form: sources, path: '/calendar-sources', read: readSources, body: (list) => ({ sources: list }) },
    { form: household, path: '/household', read: readHousehold, body: (all) => all },
    { form: config, path: '/config', read: readConfig, body: (all) => all },
  ];
  const isChanged = forms.some(({ form }) => form.isChanged);

  // -> whether everything is saved
  const save = async () => {
    setSaving(true);
    setSaveProblem('');
    try {
      for (const { form, path, read, body } of forms.filter(({ form: { isChanged: isFormChanged } }) => isFormChanged)) {
        const stored = read((await axios.get(`${API_BASE}${path}`)).data);
        const answer = await axios.post(`${API_BASE}${path}`, body(mergeChanges(form.saved, form.draft, stored).merged));
        form.adopt(read(answer.data), form.draft);
      }
      refreshBrief();
      return true;
    } catch (error) {
      setSaveProblem(problemOf(error));
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => {
    setSaveProblem('');
    forms.forEach(({ form }) => form.discard());
  };

  useEffect(() => {
    if (!isChanged) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = ''; // for older versions of Chrome
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isChanged]);

  const changedParts = () => {
    const [before, now] = ['saved', 'draft'].map((copy) => ({ config: config[copy], household: household[copy], sources: sources[copy] }));
    const names = Object.keys(PARTS).filter((name) => !isSame(PARTS[name](before), PARTS[name](now)));
    return names.length ? names : ['Settings'];
  };

  return {
    config, household, sources, problem, load, revision, refreshBrief, adoptAnswer, saving, saveProblem, save, discard, unsaved: isChanged ? changedParts() : [],
  };
};
