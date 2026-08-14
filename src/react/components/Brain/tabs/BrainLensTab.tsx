import React, { useState } from "react";
import { getString } from "../../../utils/locale";
import { SearchIcon } from "../../../utils/icons";
import { LensInquirySelector } from "../lens/LensInquirySelector";
import { LensAggregatesBar } from "../lens/LensAggregatesBar";
import { LensContradictionView } from "../lens/LensContradictionView";
import EmptyState from "@/components/ui/EmptyState";
import { ICON } from "../../../utils/iconSizes";

type Tab = "consensus" | "contradictions" | "open" | "cross";

export function BrainLensTab(): React.ReactElement {
  const [inquiryId, setInquiryId] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("contradictions");

  return (
    <div className="leadero-brain-lens-tab">
      <div className="leadero-brain-lens-header">
        <h2 className="leadero-brain-lens-title">
          {getString("lens-tab-title")}
        </h2>
        <LensInquirySelector selectedId={inquiryId} onSelect={setInquiryId} />
      </div>
      {inquiryId === null ? (
        <EmptyState
          icon={<SearchIcon size={ICON.xl} />}
          desc={getString("lens-empty-no-inquiry")}
        />
      ) : (
        <>
          <LensAggregatesBar
            inquiryId={inquiryId}
            active={tab}
            onChange={setTab}
          />
          <div className="leadero-brain-lens-content">
            {tab === "contradictions" && (
              <LensContradictionView inquiryId={inquiryId} />
            )}
            {tab === "consensus" && (
              <div className="lens-placeholder">
                {getString("lens-coming-soon")}
              </div>
            )}
            {tab === "open" && (
              <div className="lens-placeholder">
                {getString("lens-coming-soon")}
              </div>
            )}
            {tab === "cross" && (
              <div className="lens-placeholder">
                {getString("lens-coming-soon")}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
