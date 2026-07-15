/**
 * CandidateCard — Displays a single cross-domain candidate method.
 */

import React from 'react';
import { CrossDomainCandidate } from '../../../types/crossdomain';
import { getString } from '../../utils/locale';
import Button from '../ui/Button';

interface Props {
  candidate: CrossDomainCandidate;
  onSaveEntity?: (candidateId: string) => void;
}

export function CandidateCard({ candidate, onSaveEntity }: Props) {
  return (
    <div className="leadero-cd-candidate-card">
      <div className="leadero-cd-candidate-header">
        <h4>{candidate.name}</h4>
        <span className="leadero-badge leadero-badge--brand">{candidate.sourceDomain}</span>
        <span className="leadero-cd-score-badge">
          {getString('cd-isomorphism-score', { score: candidate.isomorphismScore.toFixed(2) })}
        </span>
      </div>
      <p className="leadero-cd-core-idea">{candidate.coreIdea}</p>
      <p className="leadero-cd-reasoning">{candidate.isomorphismReasoning}</p>

      <div className="leadero-cd-feasibility">
        <div className="leadero-cd-feasibility-header">
          <span>{getString('cd-migration-score', { score: candidate.migrationFeasibility.score })}</span>
          <span className="leadero-cd-stars">
            {'⭐'.repeat(candidate.migrationFeasibility.score)}
          </span>
        </div>
        <p>{candidate.migrationFeasibility.implementationPath}</p>
        {candidate.migrationFeasibility.constraints.length > 0 && (
          <div className="leadero-cd-constraints">
            {candidate.migrationFeasibility.constraints.map((c, i) => (
              <span key={i} className={`leadero-badge leadero-badge--${c.compatible ? 'green' : 'red'}`}>
                {c.name}: {c.compatible ? getString('cd-compatible') : getString('cd-incompatible')}
              </span>
            ))}
          </div>
        )}
        {candidate.migrationFeasibility.risks.length > 0 && (
          <div className="leadero-cd-risks">
            <strong>{getString('cd-risks')}: </strong>
            {candidate.migrationFeasibility.risks.join('; ')}
          </div>
        )}
      </div>

      {candidate.references.length > 0 && (
        <div className="leadero-cd-references">
          <strong>{getString('cd-references')}</strong>
          {candidate.references.map((ref, i) => (
            <div key={i} className="leadero-cd-ref-item">
              {ref.url ? <a href={ref.url} target="_blank" rel="noopener">{ref.title}</a> : ref.title}
              {ref.summary && <span> — {ref.summary}</span>}
            </div>
          ))}
        </div>
      )}

      {onSaveEntity && !candidate.savedAsEntity && (
        <Button variant="outline" size="md" onClick={() => onSaveEntity(candidate.id)}>
          {getString('cd-save-entity')}
        </Button>
      )}
      {candidate.savedAsEntity && (
        <span className="leadero-cd-saved-label">{getString('cd-saved')}</span>
      )}
    </div>
  );
}
