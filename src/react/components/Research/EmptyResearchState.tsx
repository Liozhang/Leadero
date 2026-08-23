/**
 * EmptyResearchState — Centered empty state for the Deep Research dashboard.
 * Shown when no sessions exist or no session is selected.
 */

import React from "react";
import { getString } from "../../utils/locale";
import Button from "@/components/ui/button";
import EmptyState from "@/components/ui/EmptyState";
import { BookOpenIconSvg } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";

interface EmptyResearchStateProps {
  onStartNew: () => void;
}

export function EmptyResearchState({
  onStartNew,
}: EmptyResearchStateProps): React.ReactElement {
  return (
    <EmptyState
      icon={<BookOpenIconSvg size={ICON.xl} />}
      title={getString("research-empty-title")}
      desc={
        <span className="research-dash-empty-desc">
          {getString("research-empty-desc")}
        </span>
      }
    >
      <div className="research-dash-empty-tip">
        {getString("research-empty-tip")}
      </div>
      <Button
        variant="default"
        size="default"
        className="research-dash-empty-start-btn"
        onClick={onStartNew}
      >
        {getString("research-empty-start")}
      </Button>
    </EmptyState>
  );
}
