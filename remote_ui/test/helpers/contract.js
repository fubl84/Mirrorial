import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// The invented family (backend/test/fixtures/contract), for tests that need no mirror.
const CONTRACT = new URL('../../../backend/test/fixtures/contract/', import.meta.url);
export const contract = (name) => JSON.parse(readFileSync(new URL(`${name}.json`, CONTRACT)));

export const { revisionOf } = createRequire(import.meta.url)('../../../backend/src/settings/sections.js');
