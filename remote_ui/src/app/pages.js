import { BriefPage } from '../pages/brief/BriefPage.jsx';
import { ConnectionsPage } from '../pages/connections/ConnectionsPage.jsx';
import { HomePage } from '../pages/home/HomePage.jsx';
import { MirrorPage } from '../pages/mirror/MirrorPage.jsx';
import { PeoplePage } from '../pages/people/PeoplePage.jsx';
import { SystemPage } from '../pages/system/SystemPage.jsx';

// They are all in one file for the browser. So every page still opens when the mirror does not answer any more.
export const PAGES = { home: HomePage, mirror: MirrorPage, brief: BriefPage, people: PeoplePage, connections: ConnectionsPage, system: SystemPage };
