/**
 * TokenUsageDisplay — Inline token usage stats (input/output).
 */

import React from 'react';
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

export const TokenUsageDisplay: React.FC<TokenUsageDisplayProps> = ({
  tokens,
}) => {
  if (!tokens || tokens.total === 0) return null;

  return (
    <span className="text-[length:var(--text-2xs)] text-[color:var(--fill-tertiary)]">
      {getString('token-usage-format', { input: formatTokens(tokens.prompt), output: formatTokens(tokens.completion) })}
    </span>
  );
};
