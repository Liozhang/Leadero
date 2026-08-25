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
    <div className="leadero-brain-lens-tab flex flex-col flex-1 min-h-0">
      <LensInquirySelector selectedId={inquiryId} onSelect={setInquiryId} />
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
            {(tab === "consensus" || tab === "open" || tab === "cross") && (
              <EmptyState desc={getString("lens-coming-soon")} />
            )}
          </div>
        </>
      )}
    </div>
  );
}
