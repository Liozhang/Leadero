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
    className={`leadero-spinner-wrap${className ? ` ${className}` : ''}`}
    aria-hidden="true"
  >
    <span
      className="leadero-spinner-ring"
      style={{ '--leadero-spinner-size': `${size}px` } as React.CSSProperties}
    />
  </span>
);

export default Spinner;
