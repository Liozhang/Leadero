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
  if (!n || !Number.isFinite(n)) return '0';
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function formatCost(n: number, currency?: string): string {
  if (!n || !Number.isFinite(n)) return currency === 'CNY' ? '¥0' : '$0';
  const sym = currency === 'CNY' ? '¥' : '$';
  if (n < 0.01) return `<${sym}0.01`;
  return `${sym}${n.toFixed(2)}`;
}

export const TokenUsageDisplay: React.FC<TokenUsageDisplayProps> = ({
  tokens,
  sessionId,
}) => {
  const api = useLeaderoAPI();
  const [cost, setCost] = useState(0);
  const [currency, setCurrency] = useState<string>('USD');

  useEffect(() => {
    if (!tokens || tokens.total === 0 || !api.cost?.estimateCost) return;
    try {
      const result = api.cost.estimateCost(sessionId);
      const curResult = api.cost?.getCurrency?.(sessionId);
      // In iframe mode, request() returns a Promise; in XUL mode, it returns a value directly
      if (typeof result === 'number') {
        setCost(result || 0);
      } else if (result && typeof result.then === 'function') {
        result.then((c: number) => setCost(c || 0)).catch(() => { /* cost display non-critical */ });
      }
      if (typeof curResult === 'string') {
        setCurrency(curResult);
      } else if (curResult && typeof curResult.then === 'function') {
        curResult.then((c: string) => setCurrency(c || 'USD')).catch(() => {});
      }
    } catch {}
  }, [tokens, sessionId, api]);

  if (!tokens || tokens.total === 0) return null;

  return (
    <span className="token-usage-inline">
      {getString('token-usage-format', { input: formatTokens(tokens.prompt), output: formatTokens(tokens.completion) })}
      {cost > 0 && <span className="token-usage-cost"> · {formatCost(cost, currency)}</span>}
    </span>
  );
};
