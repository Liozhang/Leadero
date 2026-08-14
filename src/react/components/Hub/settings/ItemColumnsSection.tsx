/**
 * ItemColumnsSection — itemMetrics.* 3 个 checkbox + 重启提示。
 * 消费时机：C 类（itemTree.ts 启动时注册列，改了需要重启 Zotero 才生效）。
 */
import React from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { ToggleField } from "./PrefFields";
import { AlertCircleIconSvg } from "../../../utils/icons";

export function ItemColumnsSection(): React.ReactElement {
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-item-columns">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("hub-settings-section-item-columns")}
          </h2>
        </header>
        <p className="hub-settings-view-desc">
          {getString("hub-settings-desc-item-columns")}
        </p>
        <div className="hub-settings-restart-hint">
          <AlertCircleIconSvg size={14} />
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
