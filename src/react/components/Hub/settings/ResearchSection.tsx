/**
 * ResearchSection — research output settings.
 *
 * Currently exposes the citation-style selector (`research.citationStyle`), which drives
 * in-text citation + References rendering across research reports and chat markdown.
 * Switching it broadcasts `leadero:prefChanged` → MarkdownRenderer re-resolves citations
 * via the backend CSL engine (see CiteManager.resolveCitations / render.citations).
 *
 * 消费时机：A 类（result-builder 每次报告生成时读；前端 MarkdownRenderer 实时读）。
 */
import React, { useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SelectField } from "./PrefFields";
import { bridgeRequest } from "../../../utils/bridge";

/** 回落选项：覆盖用户高频诉求（APA / GB/T 7714），后端 makeCitation 均可渲染。 */
const CURATED_STYLES = [
  { value: "apa", label: "APA" },
  { value: "ieee", label: "IEEE" },
  { value: "gb7714-2015-numeric", label: "GB/T 7714-2015（顺序编码）" },
  {
    value: "gb7714-2015-author-date",
    label: "GB/T 7714-2015（著者-出版年）",
  },
  { value: "mla", label: "MLA" },
  { value: "chicago", label: "Chicago" },
  { value: "vancouver", label: "Vancouver" },
];

export function ResearchSection(): React.ReactElement {
  // 优先用本机 Zotero 实际安装的样式（更全）；取不到则回落到上面的精简列表。
  const [options, setOptions] =
    useState<{ value: string; label: string }[]>(CURATED_STYLES);

  useEffect(() => {
    let cancelled = false;
    bridgeRequest<{ value: string; label: string }[]>(
      "settings.getCitationStyles",
    )
      .then((styles) => {
        if (cancelled || !Array.isArray(styles) || styles.length === 0) return;
        setOptions(styles);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-research">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("hub-settings-section-research")}
          </h2>
        </header>
        <p className="hub-settings-view-desc">
          {getString("hub-settings-desc-research")}
        </p>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <SelectField
              prefKey="research.citationStyle"
              labelKey="pref-research-citation-style"
              defaultValue="apa"
              options={options}
            />
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
