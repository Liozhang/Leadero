/**
 * AdvancedSection — advanced.debugLog + advanced.timeout。
 * 消费时机：A 类（logger 和 AgentEngine 每次调用读）。
 */
import { Card } from "@/components/ui/card";
import React from "react";
import { getString } from "../../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "../shared/SectionHeader";
import { ToggleField, NumberField } from "../shared/PrefFields";

export function AdvancedSection(): React.ReactElement {
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-advanced">
        <SettingsSectionHeader
          title={getString("hub-settings-section-advanced")}
          desc={getString("hub-settings-desc-advanced")}
        />
        <Card className="hub-settings-card">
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
        </Card>
      </section>
    </ErrorBoundary>
  );
}
