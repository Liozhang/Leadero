/**
 * SearchResults — Search results with <mark> highlighting and next/prev navigation.
 */

import { useAtomValue } from "jotai";
import {
  searchResultsAtom,
  searchMatchIndexAtom,
  searchErrorAtom,
} from "../../atoms/search";
import { formatRelativeTime, getString } from "../../utils/locale";
import { CloseIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import ErrorBanner from "@/components/ui/ErrorBanner";
import Button from "@/components/ui/button";

export interface SearchResultsProps {
  onNavigate: (messageId: string) => void;
  onClose: () => void;
}

export function SearchResults({ onNavigate, onClose }: SearchResultsProps) {
  const results = useAtomValue(searchResultsAtom);
  const matchIndex = useAtomValue(searchMatchIndexAtom);
  const searchError = useAtomValue(searchErrorAtom);

  if (searchError) {
    return (
      <div className="flex-1 overflow-y-auto flex flex-col">
        <ErrorBanner message={searchError} onDismiss={onClose} />
      </div>
    );
  }

  if (results.length === 0) return null;

  return (
    <div className="flex-1 overflow-y-auto flex flex-col">
      <div className="flex items-center justify-between py-[var(--space-2)] px-[var(--space-3)] text-[length:var(--text-xs)] font-semibold text-[color:var(--fill-secondary)] shrink-0">
        <span>
          {matchIndex >= 0
            ? `${matchIndex + 1}/${results.length}`
            : `${results.length} results`}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="search-results-close"
          onClick={onClose}
          ariaLabel={getString("btn-close")}
        >
          <CloseIcon size={ICON.sm} />
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto py-[var(--space-1)]">
        {results.map((r, i) => (
          <div
            key={`${r.sessionId}-${r.messageId}`}
            className={`search-result-item${i === matchIndex ? " active" : ""}`}
            role="button"
            tabIndex={0}
            onClick={() => onNavigate(r.messageId)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onNavigate(r.messageId);
              }
            }}
          >
            <div className="text-[length:var(--text-base)] text-[color:var(--fill-primary)] leading-[var(--leading-tight)]">
              {r.matchSnippet}
            </div>
            <div className="flex items-center gap-[var(--space-2)] mt-[var(--space-1)] text-[length:var(--text-xs)] text-[color:var(--fill-tertiary)]">
              <span className="text-[color:var(--fill-secondary)] font-medium">
                {r.sessionTitle}
              </span>
              <span className="px-[var(--space-1-5)] py-[var(--space-px)] rounded-sm bg-[var(--fill-quinary)] text-[length:var(--text-2xs)] uppercase">
                {r.matchRole}
              </span>
              <span className="ml-auto">
                {formatRelativeTime(r.matchTimestamp)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
