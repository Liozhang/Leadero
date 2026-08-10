/**
 * MetricsDisplay — Renders extracted research metrics as a "key numbers" card.
 *
 * Consumes the result of the `extract-paper-metrics` tool (C4): a list of
 * quantitative metrics (sample size, effect size, p-value, accuracy, etc.)
 * with name/value/unit/context. Displays them as compact stat chips so the
 * user can judge "is this evidence strong enough?" at a glance.
 *
 * When no metrics were found (empty array / AI returned nothing), shows a
 * muted note instead of an empty card.
 */

import React from 'react';
import { getString } from '../../../utils/locale';

interface MetricItem {
  name: string;
  value: string;
  unit?: string;
  context?: string;
}

interface MetricsDisplayProps {
  metrics: MetricItem[];
  method?: string;
}

export const MetricsDisplay: React.FC<MetricsDisplayProps> = ({ metrics, method }) => {
  const items = Array.isArray(metrics) ? metrics.filter(m => m && m.name && m.value != null) : [];

  if (items.length === 0) {
    return (
      <div className="tool-result-metrics">
        <div className="tool-result-metrics-empty">
          {getString('metrics-empty')}
        </div>
      </div>
    );
  }

  return (
    <div className="tool-result-metrics">
      <div className="tool-result-metrics-header">
        {getString('metrics-title')}
        {method === 'ai' && (
          <span className="tool-result-metrics-method">AI</span>
        )}
      </div>
      <div className="tool-result-metrics-grid">
        {items.map((m, i) => (
          <div key={i} className="tool-result-metric">
            <div className="tool-result-metric-value">
              {m.value}
              {m.unit && <span className="tool-result-metric-unit"> {m.unit}</span>}
            </div>
            <div className="tool-result-metric-name">{m.name}</div>
            {m.context && (
              <div className="tool-result-metric-context">{m.context}</div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
