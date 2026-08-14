/**
 * AdvancedSection — advanced.debugLog + advanced.timeout。
 * 消费时机：A 类（logger 和 AgentEngine 每次调用读）。
 */
import React from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { ToggleField, NumberField } from "./PrefFields";

export function AdvancedSection(): React.ReactElement {
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-advanced">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("hub-settings-section-advanced")}
          </h2>
        </header>
        <p className="hub-settings-view-desc">
          {getString("hub-settings-desc-advanced")}
        </p>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="advanced.debugLog"
              labelKey="pref-enable-debug-label"
            />
            <NumberField
              prefKey="advanced.timeout"
              labelKey="pref-timeout-label"
              defaultValue={300000}
              min={5000}
              max={3600000}
              step={1000}
            />
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
