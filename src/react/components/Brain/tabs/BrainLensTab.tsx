import React, { useState } from "react";
import { getString } from "../../../utils/locale";
import { SearchIcon } from "../../../utils/icons";
import { LensInquirySelector } from "../lens/LensInquirySelector";
import { LensAggregatesBar } from "../lens/LensAggregatesBar";
import { LensContradictionView } from "../lens/LensContradictionView";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/page-header";
import { ICON } from "../../../utils/iconSizes";

type Tab = "consensus" | "contradictions" | "open" | "cross";

export function BrainLensTab(): React.ReactElement {
  const [inquiryId, setInquiryId] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("contradictions");

  return (
    <div className="leadero-brain-lens-tab">
      {/* v1.33 V5：衬线标题（--font-display text-xl bold 方言）收编 PageHeader h2，
          对齐兄弟 tab；inquiry 选择器走独立工具行（Concepts 搜索行模式） */}
      <PageHeader
        titleAs="h2"
        padded={false}
        className="mb-[var(--space-4)]"
        title={getString("lens-tab-title")}
      />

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
