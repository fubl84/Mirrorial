import { PAGES } from '../../src/app/pages.js';
import { settings } from '../../src/settings/index.js';
import { TestConnections, TestMirror, TestPeople } from './TestPages.jsx';

Object.assign(PAGES, { mirror: TestMirror, people: TestPeople, connections: TestConnections });
window.settings = settings; // for settings that no page of the tests has a field for
import('../../src/main.jsx');
