/**
 * Spinner — Loading indicator (CSS-only, XUL-safe).
 */

import React from 'react';

interface SpinnerProps {
  size?: number;
  className?: string;
}

export const Spinner: React.FC<SpinnerProps> = ({ size = 16, className = '' }) => (
  <span
    className={className}
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      lineHeight: 0,
    }}
    aria-hidden="true"
  >
    <span
      style={{
        display: 'block',
        width: size,
        height: size,
        border: `2px solid var(--fill-quinary, #e0e0e0)`,
        borderTopColor: 'var(--accent-blue, #2ea8e5)',
        borderRadius: '50%',
        animation: 'leadero-spin 0.8s linear infinite',
        boxSizing: 'border-box',
      }}
    />
  </span>
);

export default Spinner;
