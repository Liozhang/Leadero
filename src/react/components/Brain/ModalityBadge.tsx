/**
 * ModalityBadge — displays epistemic modality as a colored badge.
 *
 * Used in concept cards, argument views, and report tabs.
 * Colors encode claim strength:
 *   definitive  = green (proven)
 *   probable    = blue (strong evidence)
 *   possible    = yellow (may be true)
 *   speculative = red (hypothesis only)
 *
 * @module react/components/Brain/ModalityBadge
 */

import React from "react";
import type { Modality } from "../../../types/paperAnatomy";

const MODALITY_LABELS: Record<Modality, string> = {
  definitive: "Definitive",
  probable: "Probable",
  possible: "Possible",
  speculative: "Speculative",
};

interface ModalityBadgeProps {
  modality: Modality | undefined | null;
  size?: "sm" | "md";
}

export const ModalityBadge: React.FC<ModalityBadgeProps> = ({
  modality,
  size = "sm",
}) => {
  if (!modality) return null;
  const label = MODALITY_LABELS[modality] || modality;
  const sizeClass = size === "sm" ? "leadero-modality-sm" : "leadero-modality-md";
  return (
    <span
      className={`leadero-modality-badge leadero-modality-${modality} ${sizeClass}`}
      title={`Claim strength: ${label}`}
    >
      {label}
    </span>
  );
};

/**
 * EvidenceStrengthBar — small progress bar showing Toulmin argument chain strength.
 * 0 = no supporting arguments, 1 = strong multi-source arguments.
 */
interface EvidenceStrengthBarProps {
  strength: number | undefined | null;
}

export const EvidenceStrengthBar: React.FC<EvidenceStrengthBarProps> = ({
  strength,
}) => {
  if (strength === undefined || strength === null) return null;
  const pct = Math.round((strength || 0) * 100);
  return (
    <span
      className="leadero-evidence-strength"
      title={`Evidence strength: ${pct}%`}
    >
      <span className="leadero-evidence-bar" style={{ width: `${pct}%` }} />
      <span className="leadero-evidence-text">{pct}%</span>
    </span>
  );
};

/**
 * UncertaintyIndicator — warning icon when uncertainty is high.
 */
interface UncertaintyIndicatorProps {
  score: number | undefined | null;
}

export const UncertaintyIndicator: React.FC<UncertaintyIndicatorProps> = ({
  score,
}) => {
  if (score === undefined || score === null) return null;
  if (score < 0.6) return null; // only show warning for high uncertainty
  return (
    <span
      className="leadero-uncertainty-warn"
      title={`High uncertainty (${Math.round(score * 100)}%) — evidence may be unreliable`}
    >
      ⚠
    </span>
  );
};
