/**
 * KeyValueTable — Renders object results as a key-value table.
 */

import React from 'react';
import { truncate } from '../../../../utils/truncate';

interface KeyValueTableProps {
  data: Record<string, any>;
}

export const KeyValueTable: React.FC<KeyValueTableProps> = ({ data }) => {
  const entries = Object.entries(data).filter(([k]) => !k.startsWith('_'));

  if (entries.length === 0) return null;

  return (
    <div className="tool-result-kv">
      {entries.map(([key, value]) => (
        <React.Fragment key={key}>
          <span className="tool-result-kv-key">{key}</span>
          <span className="tool-result-kv-value">
            {formatValue(value)}
          </span>
        </React.Fragment>
      ))}
    </div>
  );
};

function formatValue(value: any): string {
  if (value === null || value === undefined) return '-';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return truncate(value, 200);
  if (Array.isArray(value)) return `${value.length} items`;
  if (typeof value === 'object') return JSON.stringify(value).slice(0, 200);
  return String(value);
}
