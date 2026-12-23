import { PAGES } from '../../src/app/pages.js';
import { TestConnections, TestMirror, TestPeople } from './TestPages.jsx';

Object.assign(PAGES, { mirror: TestMirror, people: TestPeople, connections: TestConnections });
import('../../src/main.jsx');
