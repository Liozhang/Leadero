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
    <div className="reasoningChain">
      <h4>{/* Reasoning chain label - rendered by parent */}</h4>
      <div className="chainSteps">
        {steps.map((step, i) => (
          <div key={i} className="chainStep">
            <div className="chainNode">{step.from}</div>
            <div className="chainArrow">
              <span className="chainRelation">{step.relation}</span>
              {step.hop > 0 && <span className="chainHop">hop {step.hop}</span>}
            </div>
            <div className="chainNode">{step.to}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
