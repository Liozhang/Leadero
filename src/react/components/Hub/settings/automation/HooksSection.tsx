/**
 * HooksSection — hooks.config (JSON).
 *
 * 消费时机：A 类（HookManager.getHooks/saveHooks 每次读）。
 */
import { Card } from "@/components/ui/card";
import React from "react";
import { getString } from "../../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "../shared/SectionHeader";
import { TextAreaField } from "../shared/PrefFields";

export function HooksSection(): React.ReactElement {
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-hooks">
        <SettingsSectionHeader
          title={getString("pref-hooks-title")}
          desc={getString("pref-hooks-desc")}
        />
        <Card className="hub-settings-card">
          <div className="hub-settings-card-body">
            <TextAreaField
              prefKey="hooks.config"
              labelKey="pref-hooks-config"
              placeholderKey="pref-hooks-placeholder"
              rows={8}
              jsonValidate
            />
          </div>
        </Card>
      </section>
    </ErrorBoundary>
  );
}
