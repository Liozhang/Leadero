/**
 * JournalListItem — compact row for modes 'discover' and 'library'.
 *
 * Shows journal name, ISSN, one of {worksCount | libraryCount}, plus inline
 * quality badges (JCR Q, CAS Q, top, warning, predatory).
 *
 * @module react/components/JournalSearch/JournalListItem
 */

import { Card } from "@/components/ui/card";
import React from "react";
import { getString } from "../../utils/locale";
import type { JournalListItem } from "../../../types/journalSearch";
import { normalizeQuartile, formatQuartile } from "./types";

interface JournalListItemProps {
  item: JournalListItem;
  /** Which count to surface — 'works' (OpenAlex) for discover, 'library' for library mode. */
  countKind: "works" | "library";
  onClick?: (name: string, issn?: string) => void;
}

export function JournalListItemView({
  item,
  countKind,
  onClick,
}: JournalListItemProps): React.ReactElement {
  const count = countKind === "works" ? item.worksCount : item.libraryCount;
  const countLabel =
    countKind === "works"
      ? getString("journal-works-count-label")
      : getString("journal-library-count-label");

  return (
    <Card
      className="flex flex-col gap-[var(--space-1)] py-[var(--space-2)] px-[var(--space-2-5)] rounded-[var(--radius-md)] bg-[var(--hub-bg-elev)] border-[var(--hub-border-card)] cursor-pointer transition-[background-color,border-color] duration-[0.12s] hover:bg-[var(--hub-bg-hover)] hover:border-[var(--fill-quarternary)]"
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick ? () => onClick(item.name, item.issn) : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick(item.name, item.issn);
              }
            }
          : undefined
      }
    >
      <div className="flex items-center justify-between gap-[var(--space-2)]">
        <span className="font-[family-name:var(--ui-family-display)] font-semibold text-[color:var(--fill-primary)] text-[length:var(--text-base)]">
          {item.name}
        </span>
        <span className="inline-flex items-center gap-[var(--space-1-5)] shrink-0">
          {item.jifQuartile && (
            <span
              className="font-semibold text-[length:var(--text-sm)] data-[quartile='1']:text-[color:var(--accent-green)] data-[quartile='2']:text-[color:var(--accent-teal)] data-[quartile='3']:text-[color:var(--accent-yellow)] data-[quartile='4']:text-[color:var(--accent-orange)] data-[quartile='']:text-[color:var(--fill-secondary)]"
              data-quartile={normalizeQuartile(item.jifQuartile) ?? ""}
            >
              {getString("journal-jif-label").slice(0, 1)}
              {formatQuartile(item.jifQuartile)}
            </span>
          )}
          {item.cassQuartile != null && (
            <span
              className="font-semibold text-[length:var(--text-sm)] data-[quartile='1']:text-[color:var(--accent-green)] data-[quartile='2']:text-[color:var(--accent-teal)] data-[quartile='3']:text-[color:var(--accent-yellow)] data-[quartile='4']:text-[color:var(--accent-orange)] data-[quartile='']:text-[color:var(--fill-secondary)]"
              data-quartile={normalizeQuartile(item.cassQuartile) ?? ""}
            >
              {formatQuartile(item.cassQuartile)}
            </span>
          )}
          {item.cassIsTop && (
            <span className="text-[color:var(--accent-yellow-text)] text-[length:var(--text-sm)]">
              ★
            </span>
          )}
          {item.warningLevel && (
            <span className="inline-flex items-center py-[var(--space-0-5)] px-[var(--space-1-5)] rounded-[var(--radius-sm)] text-[length:var(--text-xs)] font-semibold bg-[var(--accent-yellow-bg)] text-[color:var(--accent-yellow-text)]">
              {getString("journal-warning-label")}
            </span>
          )}
          {item.isPredatory && (
            <span
              className="inline-flex items-center py-[var(--space-0-5)] px-[var(--space-1-5)] rounded-[var(--radius-sm)] text-[length:var(--text-xs)] font-semibold bg-[var(--accent-red-bg)] text-[color:var(--accent-red-strong)]"
              title={getString("journal-predatory-data-year")}
            >
              {getString("journal-predatory-label")}
            </span>
          )}
        </span>
      </div>
      <div className="flex items-center gap-[var(--space-2-5)] flex-wrap text-[length:var(--text-xs)] text-[color:var(--fill-secondary)]">
        {item.issn && <span className="tabular-nums">ISSN: {item.issn}</span>}
        {item.jif != null && (
          <span>
            {getString("journal-jif-label")} {item.jif.toFixed(1)}
          </span>
        )}
        {count != null && (
          <span>
            {countLabel} {count.toLocaleString()}
          </span>
        )}
        {item.h5Index != null && <span>h5 {item.h5Index}</span>}
      </div>
    </Card>
  );
}

export default JournalListItemView;
