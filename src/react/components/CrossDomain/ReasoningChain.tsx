/**
 * ReasoningChain — Visualizes the reasoning chain connecting user concepts to cross-domain candidates.
 */

import React from 'react';
import { ReasoningStep } from '../../../types/crossdomain';

interface Props {
  steps: ReasoningStep[];
}

export function ReasoningChain({ steps }: Props) {
  if (!steps.length) return null;

  return (
    <div className="leadero-cd-reasoning-chain">
      <h4>{/* Reasoning chain label - rendered by parent */}</h4>
      <div className="leadero-cd-chain-steps">
        {steps.map((step, i) => (
          <div key={i} className="leadero-cd-chain-step">
            <div className="leadero-cd-chain-node">{step.from}</div>
            <div className="leadero-cd-chain-arrow">
              <span className="leadero-cd-chain-relation">{step.relation}</span>
              {step.hop > 0 && <span className="leadero-cd-chain-hop">hop {step.hop}</span>}
            </div>
            <div className="leadero-cd-chain-node">{step.to}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
