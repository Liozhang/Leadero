/**
 * Spinner — Loading indicator (beaver-zotero pattern).
 */

import React from 'react';

interface SpinnerProps {
  size?: number;
  className?: string;
}

export const Spinner: React.FC<SpinnerProps> = ({ size = 16, className = '' }) => (
  <span
    className={className}
    style={{ display: 'inline-flex', alignItems: 'center', lineHeight: 0, animation: 'leadero-spin 1s linear infinite' }}
    aria-hidden="true"
    dangerouslySetInnerHTML={{
      __html: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><circle style="opacity:0.25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" fill="none"/><path style="opacity:0.75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/></svg>`,
    }}
  />
);

export default Spinner;
