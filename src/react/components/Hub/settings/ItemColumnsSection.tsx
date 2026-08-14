/**
 * ItemColumnsSection — itemMetrics.* 3 个 checkbox + 重启提示。
 * 消费时机：C 类（itemTree.ts 启动时注册列，改了需要重启 Zotero 才生效）。
 */
import React from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "./SectionHeader";
import { ToggleField } from "./PrefFields";
import { AlertCircleIconSvg } from "../../../utils/icons";
import { ICON } from "../../../utils/iconSizes";

export function ItemColumnsSection(): React.ReactElement {
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-item-columns">
        <SettingsSectionHeader
          title={getString("hub-settings-section-item-columns")}
          desc={getString("hub-settings-desc-item-columns")}
        />
        <div className="hub-settings-restart-hint">
          <AlertCircleIconSvg size={ICON.base} />
          {getString("hub-settings-need-restart")}
        </div>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="itemMetrics.showColumns"
              labelKey="prefs-item-columns-jcr"
            />
            <ToggleField
              prefKey="itemMetrics.showCASColumns"
              labelKey="prefs-item-columns-cass"
            />
            <ToggleField
              prefKey="itemMetrics.showWarningColumn"
              labelKey="prefs-item-columns-warning"
            />
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
