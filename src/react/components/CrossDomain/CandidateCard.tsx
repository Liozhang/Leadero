/**
 * CandidateCard — Displays a single cross-domain candidate method.
 */

import React from 'react';
import { CrossDomainCandidate } from '../../../types/crossdomain';
import { getString } from '../../utils/locale';
import styles from './CrossDomainPane.module.css';

interface Props {
  candidate: CrossDomainCandidate;
  onSaveEntity?: (candidateId: string) => void;
}

export function CandidateCard({ candidate, onSaveEntity }: Props) {
  return (
    <div className={styles.candidateCard}>
      <div className={styles.candidateHeader}>
        <h4>{candidate.name}</h4>
        <span className={styles.domainBadge}>{candidate.sourceDomain}</span>
        <span className={styles.scoreBadge}>
          {getString('cd-isomorphism-score', { score: candidate.isomorphismScore.toFixed(2) })}
        </span>
      </div>
      <p className={styles.coreIdea}>{candidate.coreIdea}</p>
      <p className={styles.reasoning}>{candidate.isomorphismReasoning}</p>

      <div className={styles.feasibility}>
        <div className={styles.feasibilityHeader}>
          <span>{getString('cd-migration-score', { score: candidate.migrationFeasibility.score })}</span>
          <span className={styles.stars}>
            {'⭐'.repeat(candidate.migrationFeasibility.score)}
          </span>
        </div>
        <p>{candidate.migrationFeasibility.implementationPath}</p>
        {candidate.migrationFeasibility.constraints.length > 0 && (
          <div className={styles.constraints}>
            {candidate.migrationFeasibility.constraints.map((c, i) => (
              <span key={i} className={`${styles.constraintTag} ${c.compatible ? styles.compatible : styles.incompatible}`}>
                {c.name}: {c.compatible ? getString('cd-compatible') : getString('cd-incompatible')}
              </span>
            ))}
          </div>
        )}
        {candidate.migrationFeasibility.risks.length > 0 && (
          <div className={styles.risks}>
            <strong>{getString('cd-risks')}: </strong>
            {candidate.migrationFeasibility.risks.join('; ')}
          </div>
        )}
      </div>

      {candidate.references.length > 0 && (
        <div className={styles.references}>
          <strong>{getString('cd-references')}</strong>
          {candidate.references.map((ref, i) => (
            <div key={i} className={styles.refItem}>
              {ref.url ? <a href={ref.url} target="_blank" rel="noopener">{ref.title}</a> : ref.title}
              {ref.summary && <span> — {ref.summary}</span>}
            </div>
          ))}
        </div>
      )}

      {onSaveEntity && !candidate.savedAsEntity && (
        <button className={styles.saveEntityBtn} onClick={() => onSaveEntity(candidate.id)}>
          {getString('cd-save-entity')}
        </button>
      )}
      {candidate.savedAsEntity && (
        <span className={styles.savedLabel}>{getString('cd-saved')}</span>
      )}
    </div>
  );
}
