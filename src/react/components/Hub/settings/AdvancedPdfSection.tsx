/**
 * AdvancedPdfSection — pdfAnalysis.* 7 个 checkbox。
 * 消费时机：A 类（PdfAnalyzerPipeline 每次运行时读），改完立即生效，无副作用需求。
 */
import React from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "./SectionHeader";
import { ToggleField } from "./PrefFields";

export function AdvancedPdfSection(): React.ReactElement {
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-advanced-pdf">
        <SettingsSectionHeader
          title={getString("hub-settings-section-advanced-pdf")}
          desc={getString("hub-settings-desc-advanced-pdf")}
        />
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="pdfAnalysis.enabled"
              labelKey="prefs-pdf-analysis-enable"
              defaultValue
            />
            <ToggleField
              prefKey="pdfAnalysis.columnDetection"
              labelKey="prefs-pdf-analysis-columns"
              defaultValue
            />
            <ToggleField
              prefKey="pdfAnalysis.tableDetection"
              labelKey="prefs-pdf-analysis-tables"
              defaultValue
            />
            <ToggleField
              prefKey="pdfAnalysis.formulaDetection"
              labelKey="prefs-pdf-analysis-formulas"
              defaultValue
            />
            <ToggleField
              prefKey="pdfAnalysis.chartDetection"
              labelKey="prefs-pdf-analysis-charts"
              defaultValue
            />
            <ToggleField
              prefKey="pdfAnalysis.headerFooterFilter"
              labelKey="prefs-pdf-analysis-header-footer"
              defaultValue
            />
            <ToggleField
              prefKey="pdfAnalysis.citationDetection"
              labelKey="prefs-pdf-analysis-citations"
              defaultValue
            />
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
