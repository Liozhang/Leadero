/**
 * stat-card.tsx — unified StatCard for Home / Usage / Brain dashboards.
 *
 * Consolidates three isomorphic implementations:
 *   - HomePane local StatCard (hub-home-stat-* classes, icon-right layout)
 *   - Usage ReadingTimeDashboard / UsageDashboard (leadero-stat-card + stat-head, icon-left)
 *   - BrainOverview (leadero-stat-card + direct stat-label, no icon wrapper)
 *
 * All visual styling stays in leadero-shared.css (.leadero-stat-card *).
 * This component is a structural wrapper only — zero hard-coded colors/spacing.
 *
 * @module react/components/ui/stat-card
 */

import * as React from "react";
import { cn } from "@/lib/utils";

interface StatCardProps {
  /** Left/start icon (lucide SVG, etc.). When present, label moves into a stat-head row. */
  icon?: React.ReactNode;
  /** Where the icon sits relative to the label when icon is present. */
  iconPosition?: "start" | "end";
  /** Label text/node. Rendered inside stat-head when icon is present, bare stat-label otherwise. */
  label: React.ReactNode;
  /** Main value (pre-formatted number or text). */
  value: React.ReactNode;
  /** Optional sub/meta line below the value. */
  sub?: React.ReactNode;
  /** Sub text tone. "neutral" is the default render path (no extra class). */
  subTone?: "success" | "warning" | "neutral";
  /** Inline badge rendered after the value (e.g. weekly delta). */
  weekly?: React.ReactNode;
  /** Primary variant (brand tinted background + border). */
  primary?: boolean;
  /** Extra classes merged onto the root. */
  className?: string;
}

function StatCard({
  icon,
  iconPosition = "start",
  label,
  value,
  sub,
  subTone,
  weekly,
  primary,
  className,
}: StatCardProps): React.ReactElement {
  return (
    <div
      data-slot="stat-card"
      className={cn(
        "leadero-stat-card",
        primary && "primary",
        className,
      )}
    >
      {icon ? (
        <div
          className={cn(
            "stat-head",
            iconPosition === "end" && "justify-between",
          )}
        >
          {iconPosition === "start" && icon}
          {label && <span className="stat-label">{label}</span>}
          {iconPosition === "end" && icon}
        </div>
      ) : label ? (
        <span className="stat-label">{label}</span>
      ) : null}
      <div className="stat-value">
        {value}
        {weekly && <span className="stat-weekly">{weekly}</span>}
      </div>
      {sub && (
        <div
          className={cn(
            "stat-sub",
            subTone && subTone !== "neutral" && `is-${subTone}`,
          )}
        >
          {sub}
        </div>
      )}
    </div>
  );
}

export { StatCard };
export default StatCard;
