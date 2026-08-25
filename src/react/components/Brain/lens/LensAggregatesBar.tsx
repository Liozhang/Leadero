import React, { useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import { toErrorMessage } from "../../../utils/error";
import { brainRequest } from "../shared";
import { TabBar } from "@/components/ui/tabs";
import ErrorBanner from "@/components/ui/ErrorBanner";

type Tab = "consensus" | "contradictions" | "open" | "cross";

export function LensAggregatesBar({
  inquiryId,
  active,
  onChange,
}: {
  inquiryId: number;
  active: Tab;
  onChange: (t: Tab) => void;
}): React.ReactElement {
  const [counts, setCounts] = useState({
    consensus: 0,
    contradictions: 0,
    open: 0,
    crossDomain: 0,
  });
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    setLoadError(null);
    brainRequest<{
      consensus: number;
      contradictions: number;
      open: number;
      crossDomain: number;
    }>("lens.getAggregateCounts", { inquiryId }).then(
      (r) => {
        if (r) setCounts(r);
      },
      (e: unknown) => {
        // CLAUDE.md: 用户操作必须有反馈 — 不允许静默吞错显示假 0
        setLoadError(toErrorMessage(e));
      },
    );
  }, [inquiryId]);

  const tabs: { id: Tab; count: number; labelKey: string }[] = [
    {
      id: "consensus",
      count: counts.consensus,
      labelKey: "lens-tab-consensus",
    },
    {
      id: "contradictions",
      count: counts.contradictions,
      labelKey: "lens-tab-contradictions",
    },
    { id: "open", count: counts.open, labelKey: "lens-tab-open" },
    { id: "cross", count: counts.crossDomain, labelKey: "lens-tab-cross" },
  ];

  if (loadError) {
    return (
      <ErrorBanner
        message={`${getString("lens-error-load-failed")}: ${loadError}`}
      />
    );
  }

  return (
    <div className="lens-aggregates-bar">
      {/* 共享 TabBar (pill variant) 提供完整 WAI-ARIA 键盘导航。
          label 含计数（ReactNode 支持）。 */}
      <TabBar
        activeId={active}
        onChange={(id) => onChange(id as Tab)}
        tabs={tabs.map((t) => ({
          id: t.id,
          // 仅 contradictions 已实现视图；其余为占位 tab，显示计数会误导用户以为有内容
          label:
            t.id === "contradictions"
              ? (
                  <span className="inline-flex items-center gap-[var(--space-1)]">
                    {getString(t.labelKey)}
                    <span className="[font-variant-numeric:tabular-nums] text-[color:var(--text-tertiary)]">{t.count}</span>
                  </span>
                )
              : getString(t.labelKey),
        }))}
        ariaLabel={getString("lens-tab-title")}
        className="lens-aggregates-tabs"
      />
    </div>
  );
}
