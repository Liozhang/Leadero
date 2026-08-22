/**
 * AutoScanSection — autoScan.* 2 字段。
 * 消费时机：B 类（AutoAnalyzer.config），走 setAutoAnalyzerParam。
 */
import { Card } from "@/components/ui/card";
import React from "react";
import { getString } from "../../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "../shared/SectionHeader";
import { ToggleField } from "../shared/PrefFields";

export function AutoScanSection(): React.ReactElement {
  const writeCase = "settings.setAutoAnalyzerParam";
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-auto-scan">
        <SettingsSectionHeader
          title={getString("pref-tab-auto-scan")}
          desc={getString("pref-auto-scan-desc")}
        />
        <Card className="hub-settings-card">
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
        </Card>
      </section>
    </ErrorBoundary>
  );
}
