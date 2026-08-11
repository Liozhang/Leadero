/**
 * AutoScanSection — autoScan.* 2 字段。
 * 消费时机：B 类（AutoAnalyzer.config），走 setAutoAnalyzerParam。
 */
import React from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { ToggleField } from "./PrefFields";

export function AutoScanSection(): React.ReactElement {
  const writeCase = "settings.setAutoAnalyzerParam";
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-auto-scan">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("pref-tab-auto-scan")}
          </h2>
        </header>
        <p className="hub-settings-view-desc">
          {getString("pref-auto-scan-desc")}
        </p>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="autoScan.enabled"
              labelKey="pref-auto-scan-enabled-label"
              writeCase={writeCase}
            />
            <ToggleField
              prefKey="autoScan.createNote"
              labelKey="pref-auto-scan-create-note-label"
              writeCase={writeCase}
            />
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
