/**
 * AutoActionsSection — autoActions.* 5 字段。
 * 消费时机：B 类（AutoActions.config 缓存），必须走 setAutoActionsParam 触发 reload。
 */
import { Card } from "@/components/ui/card";
import React from "react";
import { getString } from "../../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "../shared/SectionHeader";
import { ToggleField, NumberField } from "../shared/PrefFields";

export function AutoActionsSection(): React.ReactElement {
  const writeCase = "settings.setAutoActionsParam";
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-auto-actions">
        <SettingsSectionHeader
          title={getString("pref-auto-actions-title")}
          desc={getString("pref-auto-actions-desc")}
        />
        <Card className="hub-settings-card">
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="autoActions.retractionCheck"
              labelKey="pref-auto-actions-retraction-check-label"
              writeCase={writeCase}
            />
            <ToggleField
              prefKey="autoActions.annotationTagSync"
              labelKey="pref-auto-actions-annotation-tag-sync-label"
              writeCase={writeCase}
            />
            <ToggleField
              prefKey="autoActions.duplicateCheck"
              labelKey="pref-auto-actions-duplicate-check-label"
              writeCase={writeCase}
            />
            <ToggleField
              prefKey="autoActions.citationResolve"
              labelKey="pref-auto-actions-citation-resolve-label"
              writeCase={writeCase}
            />
            <NumberField
              prefKey="autoActions.delay"
              labelKey="pref-auto-actions-delay"
              defaultValue={3000}
              min={1000}
              max={30000}
              step={1000}
              writeCase={writeCase}
            />
            {/* 注：autoActions.retractionTagName 在原生 XHTML 无对应 UI；保留 pref 但不暴露在 Hub */}
          </div>
        </Card>
      </section>
    </ErrorBoundary>
  );
}
