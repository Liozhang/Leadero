/**
 * SearchResultDisplay — Renders academic search results as paper cards.
 */

import React, { useState } from "react";
import { ChevronDownIcon } from "../../../utils/icons";
import { ICON } from "../../../utils/iconSizes";
import { getString } from "../../../utils/locale";
import { truncate } from "../../../../utils/truncate";
import { formatAuthors } from "../../../utils/formatAuthors";
import Button from "@/components/ui/button";

interface SearchResultDisplayProps {
  results: any[];
}

const MAX_VISIBLE = 5;

export const SearchResultDisplay: React.FC<SearchResultDisplayProps> = ({
  results,
}) => {
  const [expanded, setExpanded] = useState(false);

  if (!Array.isArray(results) || results.length === 0) return null;

  const visible = expanded ? results : results.slice(0, MAX_VISIBLE);
  const hasMore = results.length > MAX_VISIBLE;

  return (
    <div className="tool-result-search">
      {visible.map((item, i) => (
        <SearchResultItem
          key={item.doi || item.title || `result-${i}`}
          item={item}
        />
      ))}
      {hasMore && (
        <Button
          variant="ghost"
          size="sm"
          className="tool-result-search-more"
          onClick={() => setExpanded(!expanded)}
        >
          <ChevronDownIcon
            size={ICON.xs}
            className={`chevron-toggle${expanded ? " expanded" : ""}`}
          />
          {expanded
            ? getString("btn-show-less")
            : getString("btn-show-more-results", {
                count: results.length - MAX_VISIBLE,
              })}
        </Button>
      )}
    </div>
  );
};

/* ==================== SearchResultItem ==================== */

interface SearchResultItemProps {
  item: any;
}

const SearchResultItem: React.FC<SearchResultItemProps> = ({ item }) => {
  const title = item.title || item.name || getString("common-untitled");
  const authors = formatAuthors(item.authors || item.author);
  const year = item.year || item.date?.substring(0, 4) || "";
  const source = item.source || item.journal || item.venue || "";
  const abstract = item.abstract || item.summary || "";
  const doi = item.doi || item.url || "";
  // AI-generated relevance explanation (only present for AI-scored results,
  // e.g. search-online-papers). Helps users decide "should I read this?".
  const relevanceReason = item.relevanceReason || "";

  const meta = [authors, year, source].filter(Boolean).join(" · ");

  return (
    <div className="tool-result-search-item">
      <div className="tool-result-search-title">{title}</div>
      {meta && <div className="tool-result-search-meta">{meta}</div>}
      {relevanceReason && (
        <div className="tool-result-search-relevance">{relevanceReason}</div>
      )}
      {abstract && (
        <div className="tool-result-search-abstract">
          {truncate(abstract, 150)}
        </div>
      )}
      {doi && <div className="tool-result-search-doi">{doi}</div>}
    </div>
  );
};
