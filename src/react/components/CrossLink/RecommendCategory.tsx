/**
 * RecommendCategory — Collapsible category group for recommendations.
 */

import React, { useState } from "react";
import type { RecommendCategory as RecommendCategoryType } from "../../../core/crosslink/PaperRecommendService";
import { RecommendItem } from "./RecommendItem";
import { getString } from "../../utils/locale";
import { Spinner } from "@/components/ui/Spinner";

interface RecommendCategoryProps {
  category: RecommendCategoryType;
  /** Item whose recommendations are shown (passed through to items) */
  sourceItemId?: number | null;
}

const CATEGORY_LABEL_KEYS: Record<string, string> = {
  citations: "recommend-category-citations",
  cited_by: "recommend-category-cited-by",
  similar: "recommend-category-similar",
  in_library: "recommend-category-in-library",
};

export function RecommendCategory({
  category,
  sourceItemId,
}: RecommendCategoryProps) {
  const [expanded, setExpanded] = useState(false);
  const label = getString(CATEGORY_LABEL_KEYS[category.key]) || category.key;

  const count = category.papers.length;
  const isLoading = category.loading;
  const hasError = !!category.error;
  const isEmpty = !isLoading && !hasError && count === 0;

  // Hide categories with no DOI error
  if (category.error === "no_doi") return null;

  return (
    <div className="recommend-category">
      <div
        className="recommend-category-header"
        onClick={() => setExpanded(!expanded)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.currentTarget.click();
          }
        }}
      >
        <span className="recommend-category-arrow">
          {expanded ? "\u25BC" : "\u25B6"}
        </span>
        <span className="recommend-category-label">{label}</span>
        <span className="recommend-category-count">
          {isLoading ? "..." : count}
        </span>
      </div>

      {expanded && (
        <div className="recommend-category-content">
          {isLoading && (
            <div className="recommend-category-loading">
              <Spinner size={12} />
            </div>
          )}
          {hasError && !isLoading && (
            <div className="recommend-category-error">
              {getString("recommend-category-error")}
            </div>
          )}
          {isEmpty && !isLoading && (
            <div className="common-no-results">
              {getString("common-no-results")}
            </div>
          )}
          {!isLoading &&
            category.papers.map((paper, i) => (
              <RecommendItem
                key={paper.itemId || `${paper.title}-${i}`}
                paper={paper}
                sourceItemId={sourceItemId}
              />
            ))}
        </div>
      )}
    </div>
  );
}
