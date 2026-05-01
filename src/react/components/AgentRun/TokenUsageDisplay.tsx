/**
 * TokenUsageDisplay — Inline token usage stats (input/output/cost).
 */

import React from 'react';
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
  const api = useLeaderoAPI();

  if (!tokens || tokens.total === 0) return null;

  const cost = api.cost.estimateCost
    ? (api.cost.estimateCost(sessionId) || 0)
    : 0;

  return (
    <span className="token-usage-inline">
      {formatTokens(tokens.prompt)} in / {formatTokens(tokens.completion)} out
      {cost > 0 && <span className="token-usage-cost"> · {formatCost(cost)}</span>}
    </span>
  );
};
