/**
 * TokenUsageDisplay — Inline token usage stats (input/output/cost).
 */

import React, { useEffect, useState } from 'react';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import { getString } from '../../utils/locale';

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
  const [cost, setCost] = useState(0);

  useEffect(() => {
    if (!tokens || tokens.total === 0 || !api.cost?.estimateCost) return;
    try {
      const result = api.cost.estimateCost(sessionId);
      // In iframe mode, request() returns a Promise; in XUL mode, it returns a number directly
      if (typeof result === 'number') {
        setCost(result || 0);
      } else if (result && typeof result.then === 'function') {
        result.then((c: number) => setCost(c || 0)).catch(() => {});
      }
    } catch {}
  }, [tokens, sessionId, api]);

  if (!tokens || tokens.total === 0) return null;

  return (
    <span className="token-usage-inline">
      {getString('token-usage-format', { input: formatTokens(tokens.prompt), output: formatTokens(tokens.completion) })}
      {cost > 0 && <span className="token-usage-cost"> · {formatCost(cost)}</span>}
    </span>
  );
};
