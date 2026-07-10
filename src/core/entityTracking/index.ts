/**
 * entityTracking — Singleton exports
 *
 * @module core/entityTracking
 */

import { EntityTracker } from './EntityTracker';
import { ORCIDClient } from './ORCIDClient';
import { OpenAlexAuthorClient } from './OpenAlexAuthorClient';

export { EntityTracker, ORCIDClient, OpenAlexAuthorClient };

export const entityTracker = new EntityTracker();
export const orcidClient = new ORCIDClient();
export const openAlexAuthorClient = new OpenAlexAuthorClient();
