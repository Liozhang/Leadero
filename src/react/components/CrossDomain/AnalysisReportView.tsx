/**
 * AnalysisReportView — Phase 2: Displays the analysis report with streaming progress.
 */

import React from 'react';
import { useCrossDomain } from '../../hooks/useCrossDomain';
import { CandidateCard } from './CandidateCard';
import { ReasoningChain } from './ReasoningChain';
import { getString } from '../../utils/locale';

export function AnalysisReportView() {
  const { messages, report, phase, progress, saveEntity } = useCrossDomain();

  const reportData = report as {
    problemStructure?: { abstractDescription?: string; conceptTags?: string[]; structureType?: string };
    candidates?: Array<{ id: string }>;
    reasoningChain?: unknown[];
  } | null;

  // Show progress messages while analyzing
  if (phase === 'analyzing') {
    const progressMsg = messages.filter(m => m.messageType === 'analysis_progress');
    const lastProgress = progressMsg[progressMsg.length - 1];
    return (
      <div className="leadero-cd-analysis-progress">
        <div className="leadero-cd-progress-indicator">
          <div className="leadero-cd-spinner" />
          <p>{progress?.message || getString('cd-progress-abstraction')}</p>
        </div>
        {progressMsg.map((m, i) => (
          <div key={i} className="leadero-cd-progress-log">{m.content}</div>
        ))}
      </div>
    );
  }

  if (!reportData || phase !== 'report') {
    return (
      <div className="leadero-cd-analysis-progress">
        <p>{getString('cd-progress-report')}</p>
      </div>
    );
  }

  const candidates = reportData.candidates ?? [];
  const reasoningChain = reportData.reasoningChain ?? [];

  return (
    <div className="leadero-cd-analysis-report">
      <div className="leadero-cd-section">
        <h3>{getString('cd-section-problem-structure')}</h3>
        <p>{reportData.problemStructure?.abstractDescription || ''}</p>
        <div className="leadero-cd-tags">
          {reportData.problemStructure?.conceptTags?.map((tag: string, i: number) => (
            <span key={i} className="leadero-badge leadero-badge--blue">{tag}</span>
          ))}
        </div>
        <span className="leadero-cd-structure-type">
          {getString('cd-structure-type', { type: reportData.problemStructure?.structureType || '' })}
        </span>
      </div>

      <div className="leadero-cd-section">
        <h3>{getString('cd-section-candidates', { count: candidates.length })}</h3>
        <div className="leadero-cd-candidates-list">
          {candidates.map((c: { id: string }) => (
            <CandidateCard
              key={c.id}
              candidate={c as any}
              onSaveEntity={saveEntity}
            />
          ))}
        </div>
      </div>

      {reasoningChain.length > 0 && (
        <ReasoningChain steps={reasoningChain as any} />
      )}
    </div>
  );
}
