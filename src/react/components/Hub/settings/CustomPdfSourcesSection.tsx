/**
 * CustomPdfSourcesSection — pdfFinder.customSources JSON textarea。
 * 消费时机：A 类（PDFFinder 每次查找读）。
 */
import React from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { TextAreaField } from "./PrefFields";

export function CustomPdfSourcesSection(): React.ReactElement {
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-custom-pdf-sources">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("hub-settings-section-custom-pdf-sources")}
          </h2>
        </header>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <TextAreaField
              prefKey="pdfFinder.customSources"
              labelKey="prefs-custom-pdf-json-label"
              placeholderKey="pref-custom-pdf-placeholder"
              rows={4}
              jsonValidate
            />
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
