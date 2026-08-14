/**
 * AutoAnalysisSection — autoAnalyze.* 4 字段。
 * 消费时机：B 类（AutoAnalyzer.config 缓存），必须走 setAutoAnalyzerParam 触发 reload。
 */
import React from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { ToggleField, NumberField } from "./PrefFields";

export function AutoAnalysisSection(): React.ReactElement {
  const writeCase = "settings.setAutoAnalyzerParam";
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-auto-analysis">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("pref-tab-auto-analysis")}
          </h2>
        </header>
        <p className="hub-settings-view-desc">
          {getString("hub-settings-desc-auto-analysis")}
        </p>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="autoAnalyze.new"
              labelKey="pref-auto-new-label"
              writeCase={writeCase}
            />
            <ToggleField
              prefKey="autoAnalyze.tagChange"
              labelKey="pref-auto-tag-label"
              writeCase={writeCase}
            />
            <ToggleField
              prefKey="autoAnalyze.annotation"
              labelKey="pref-auto-annotation-label"
              writeCase={writeCase}
            />
            <NumberField
              prefKey="autoAnalyze.delay"
              labelKey="pref-auto-delay"
              defaultValue={2000}
              min={500}
              max={10000}
              step={500}
              writeCase={writeCase}
            />
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
