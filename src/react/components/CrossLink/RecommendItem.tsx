/**
 * RecommendItem — Single paper entry in the recommendation list.
 */

import type { RecommendedPaper } from "../../../core/crosslink/PaperRecommendService";
import { sendToBackend } from "../../utils/bridge";
import { getString } from "../../utils/locale";
import { Badge } from "@/components/ui/Badge";

interface RecommendItemProps {
  paper: RecommendedPaper;
}

export function RecommendItem({ paper }: RecommendItemProps) {
  function handleClick() {
    if (paper.inLibrary && paper.itemId) {
      sendToBackend("navigateToPdf", { itemId: paper.itemId });
    }
    // External papers: no-op for now (can add openExternalUrl bridge handler later)
  }

  const isClickable = paper.inLibrary && !!paper.itemId;

  return (
    <div
      className={`recommend-item ${isClickable ? "clickable" : ""}`}
      onClick={isClickable ? handleClick : undefined}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.currentTarget.click();
        }
      }}
      title={paper.doi ? `DOI: ${paper.doi}` : undefined}
    >
      <div className="recommend-item-title">{paper.title}</div>
      <div className="recommend-item-meta">
        {paper.authors && (
          <span className="recommend-item-authors">{paper.authors}</span>
        )}
        {paper.year && (
          <span className="recommend-item-year">{paper.year}</span>
        )}
        {paper.inLibrary && paper.itemId && (
          <Badge tone="success">{getString("recommend-item-in-library")}</Badge>
        )}
        {paper.doi && (
          <span className="recommend-item-doi" title={paper.doi}>
            {getString("common-doi")}
          </span>
        )}
      </div>
    </div>
  );
}
