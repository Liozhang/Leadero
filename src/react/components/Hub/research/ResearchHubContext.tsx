/**
 * ResearchHubContext — React Context wrapping useResearchHub.
 *
 * Lives at the top of HubRoot so the research store persists across Hub func
 * switches (graph ↔ research ↔ …). Pane / sidebar / method-selector consume
 * via useResearchHubContext instead of re-mounting the store.
 */

import { createContext, useContext } from 'react';
import { useResearchHub } from './useResearchHub';

type ResearchHubValue = ReturnType<typeof useResearchHub>;

const ResearchHubContext = createContext<ResearchHubValue | null>(null);

export function ResearchHubProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const hub = useResearchHub();
  return <ResearchHubContext.Provider value={hub}>{children}</ResearchHubContext.Provider>;
}

export function useResearchHubContext(): ResearchHubValue {
  const ctx = useContext(ResearchHubContext);
  if (!ctx) throw new Error('useResearchHubContext must be used within ResearchHubProvider');
  return ctx;
}
