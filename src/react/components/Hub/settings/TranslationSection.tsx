/**
 * TranslationSection — translate.enabled / translate.auto / translate.maxChars。
 * 消费时机：A 类（readerSections.ts 和 ToolManager 每次读）。
 */
import React from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "../../ui/ErrorBoundary";
import { ToggleField, NumberField } from "./PrefFields";

export function TranslationSection(): React.ReactElement {
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-translation">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("hub-settings-section-translation")}
          </h2>
        </header>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="translate.enabled"
              labelKey="pref-translate-section-enabled"
            />
            <ToggleField
              prefKey="translate.auto"
              labelKey="pref-translate-auto"
            />
            <NumberField
              prefKey="translate.maxChars"
              labelKey="pref-translate-maxchars"
              defaultValue={10000}
              min={100}
              max={50000}
              step={100}
            />
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
