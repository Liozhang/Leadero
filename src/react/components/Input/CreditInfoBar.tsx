/**
 * CreditInfoBar — Shows credit/cost information in the input area.
 * Matches beaver-zotero's CreditInfoBar pattern:
 * - SpeedIcon + dynamic text based on credit status
 * - Dismiss button
 * - Auto-dismiss after 5 minutes
 */

import React, { useState, useEffect } from 'react';
import { SpeedIcon, CancelIcon } from '../../utils/icons';

interface CreditInfoBarProps {
  cost?: number;
  currency?: string;
  onDismiss?: () => void;
}

export const CreditInfoBar: React.FC<CreditInfoBarProps> = ({
  cost = 0,
  currency = 'USD',
  onDismiss,
}) => {
  const [isDismissed, setIsDismissed] = useState(false);

  // Auto-dismiss after 5 minutes
  useEffect(() => {
    if (cost <= 0) return;
    const timeout = setTimeout(() => setIsDismissed(true), 300000);
    return () => clearTimeout(timeout);
  }, [cost]);

  if (isDismissed || cost <= 0) return null;

  const costStr = cost < 0.01 ? `<$${cost.toFixed(4)}` : `$${cost.toFixed(2)}`;

  return (
    <div className="credit-info-bar">
      <SpeedIcon size={14} />
      <span className="credit-info-text">Session cost: {costStr}</span>
      <span className="flex-1" />
      {onDismiss && (
        <button className="variant-ghost icon-only" onClick={() => { setIsDismissed(true); onDismiss(); }}>
          <CancelIcon size={12} />
        </button>
      )}
    </div>
  );
};
