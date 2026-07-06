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
import styles from './CrossDomainPane.module.css';

export function CrossDomainPane() {
  const { phase, loadSessions } = useCrossDomain();

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  return (
    <div className={`leadero-root ${styles.cdPane}`}>
      <div className={styles.layout}>
        <div className={styles.sidebar}>
          <SessionListPanel />
        </div>
        <div className={styles.main}>
          {phase === 'input' && <ProblemInputView />}
          {(phase === 'analyzing' || phase === 'report') && <AnalysisReportView />}
          {phase === 'discussion' && <DiscussionView />}
        </div>
      </div>
    </div>
  );
}
