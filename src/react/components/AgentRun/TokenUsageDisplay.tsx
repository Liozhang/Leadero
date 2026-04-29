/**
 * TokenUsageDisplay — Token usage info in a tooltip.
 * Matches beaver-zotero's TokenUsageDisplay pattern:
 * - Dollar icon button triggers tooltip
 * Tooltip shows Input/Output tokens + cost
 */

import React, { useState } from 'react';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';

interface TokenUsageDisplayProps {
  tokens?: { prompt: number; completion: number; total: number };
  sessionId: string;
}

function formatTokens(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function formatCost(n: number): string {
  if (n < 0.01) return `<$${n.toFixed(4)}`;
  return `$${n.toFixed(2)}`;
}

export const TokenUsageDisplay: React.FC<TokenUsageDisplayProps> = ({
  tokens,
  sessionId,
}) => {
  const [showDetails, setShowDetails] = useState(false);
  const api = useLeaderoAPI();
  const cost = tokens?.total
    ? (api.cost?.estimateCost?.(sessionId) || 0)
    : 0;

  if (!tokens || tokens.total === 0) return null;

  return (
    <div className="token-usage-wrapper">
      <button
        className="variant-ghost icon-only scale-11 cursor-default"
        onClick={() => setShowDetails(!showDetails)}
        title="Token usage"
      >
        <span
          style={{ display: 'inline-flex', alignItems: 'center', lineHeight: 0 }}
          dangerouslySetInnerHTML={{ __html: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v12"/><path d="M8 12h8"/></svg>' }}
        />
      </button>

      {showDetails && (
        <div className="token-usage-tooltip">
          <div className="token-usage-row">
            <span className="font-color-secondary">Input:</span>
            <span className="font-color-primary">{formatTokens(tokens.prompt)}</span>
          </div>
          <div className="token-usage-row">
            <span className="font-color-secondary">Output:</span>
            <span className="font-color-primary">{formatTokens(tokens.completion)}</span>
          </div>
          {cost > 0 && (
            <>
              <div className="token-usage-divider" />
              <div className="token-usage-row">
                <span className="font-color-secondary">Cost:</span>
                <span className="font-color-primary">{formatCost(cost)}</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
