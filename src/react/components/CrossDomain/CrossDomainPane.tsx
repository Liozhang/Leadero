/**
 * CrossDomainPane — Top-level container for the cross-domain discovery feature.
 *
 * Provides a sidebar + main layout with session list and phase-based content area.
 */

import React, { useEffect } from 'react';
import { SessionListPanel } from './SessionListPanel';
import { ProblemInputView } from './ProblemInputView';
import { AnalysisReportView } from './AnalysisReportView';
import { DiscussionView } from './DiscussionView';
import { useCrossDomain } from '../../hooks/useCrossDomain';
export function CrossDomainPane() {
  const { phase, loadSessions } = useCrossDomain();

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  return (
    <div className={`leadero-root leadero-cd-pane`}>
      <div className="leadero-cd-layout">
        <div className="leadero-cd-sidebar">
          <SessionListPanel />
        </div>
        <div className="leadero-cd-main">
          {phase === 'input' && <ProblemInputView />}
          {(phase === 'analyzing' || phase === 'report') && <AnalysisReportView />}
          {phase === 'discussion' && <DiscussionView />}
        </div>
      </div>
    </div>
  );
}
