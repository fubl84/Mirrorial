// OpenAI models that go away. Read on https://developers.openai.com/api/docs/deprecations on 2026-12-22.
// A model that is missing here is still caught: the first "model_not_found" answer replaces it (rememberMissing).

const { OFFICIAL_BASE_URL } = require('./openai');

const DAY_MS = 86400000;
const NOTICE_DAYS = 60;
const REPLACEMENT = 'gpt-6-luna';

// Snapshots are listed one by one because they do not all go on the same day (gpt-4o-2024-05-13 went earlier).
const RETIRED = [
  { lastDay: '2026-12-11', models: ['gpt-5-mini', 'gpt-5-mini-2025-08-07', 'gpt-5-nano', 'gpt-5-nano-2025-08-07'] },
  {
    lastDay: '2027-01-14',
    models: [
      'gpt-4.1-mini', 'gpt-4.1-mini-2025-04-14',
      'gpt-4o', 'gpt-4o-2024-08-06', 'gpt-4o-2024-11-20',
      'gpt-4o-mini', 'gpt-4o-mini-2024-07-18',
    ],
  },
  { lastDay: '2027-04-01', models: ['gpt-5.4-nano', 'gpt-5.4-nano-2026-03-17'] },
];

const LAST_DAYS = new Map(RETIRED.flatMap(({ lastDay, models }) => models.map((model) => [model, lastDay])));

// Model -> when OpenAI said it does not have it. In memory only: a restart costs one extra request.
const missingSince = new Map();

// Another server may still have the model, so only OpenAI's own address counts.
const isOpenAi = ({ provider, baseUrl }) => provider === 'openai'
  && ['', OFFICIAL_BASE_URL].includes(`${baseUrl || ''}`.trim().replace(/\/+$/, ''));

const getState = (model, lastDay, now) => {
  const lastDayMs = lastDay ? Date.parse(lastDay) : Infinity;
  if (now >= lastDayMs) {
    return 'retired';
  }
  if (missingSince.has(model) && now - missingSince.get(model) < DAY_MS) {
    return 'not_found';
  }
  return now >= lastDayMs - NOTICE_DAYS * DAY_MS ? 'retires' : 'ok';
};

// { model, asked, state: 'ok' | 'retires' | 'retired' | 'not_found', lastDay, replacement }.
// `model` is the one to send, `replacement` the one that takes over (null while nothing is planned).
const effectiveModel = ({ provider, model, baseUrl }, now) => {
  const asked = `${model || ''}`.trim();
  if (!isOpenAi({ provider, baseUrl }) || asked === REPLACEMENT) {
    return { model: asked, asked, state: 'ok', lastDay: null, replacement: null };
  }
  const lastDay = LAST_DAYS.get(asked) || null;
  const state = getState(asked, lastDay, now);
  return {
    model: ['retired', 'not_found'].includes(state) ? REPLACEMENT : asked,
    asked,
    state,
    lastDay,
    replacement: state === 'ok' ? null : REPLACEMENT,
  };
};

// `model` is the one that was sent.
const rememberMissing = ({ provider, model, baseUrl }, now) => {
  if (isOpenAi({ provider, baseUrl })) {
    missingSince.set(model, now);
  }
};

module.exports = {
  effectiveModel,
  rememberMissing,
};
