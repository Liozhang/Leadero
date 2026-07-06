/**
 * ReasoningChain — Visualizes the reasoning chain connecting user concepts to cross-domain candidates.
 */

import React from 'react';
import { ReasoningStep } from '../../../types/crossdomain';
import styles from './CrossDomainPane.module.css';

interface Props {
  steps: ReasoningStep[];
}

export function ReasoningChain({ steps }: Props) {
  if (!steps.length) return null;

  return (
    <div className={styles.reasoningChain}>
      <h4>{/* Reasoning chain label - rendered by parent */}</h4>
      <div className={styles.chainSteps}>
        {steps.map((step, i) => (
          <div key={i} className={styles.chainStep}>
            <div className={styles.chainNode}>{step.from}</div>
            <div className={styles.chainArrow}>
              <span className={styles.chainRelation}>{step.relation}</span>
              {step.hop > 0 && <span className={styles.chainHop}>hop {step.hop}</span>}
            </div>
            <div className={styles.chainNode}>{step.to}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
