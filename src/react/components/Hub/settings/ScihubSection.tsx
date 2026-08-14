/**
 * ScihubSection — scihub.mirrors textarea + 重启提示。
 * 消费时机：B 类（CaptchaRegistration 启动时 push 进 CHALLENGE_URLS，无 live reload 路径）。
 */
import React from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { TextAreaField } from "./PrefFields";
import { AlertCircleIconSvg } from "../../../utils/icons";

export function ScihubSection(): React.ReactElement {
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-scihub">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("hub-settings-section-scihub")}
          </h2>
        </header>
        <p className="hub-settings-view-desc">
          {getString("hub-settings-desc-scihub")}
        </p>
        <div className="hub-settings-restart-hint">
          <AlertCircleIconSvg size={14} />
          {getString("hub-settings-need-restart")}
        </div>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <TextAreaField
              prefKey="scihub.mirrors"
              labelKey="pref-scihub-mirrors-label"
              placeholderKey="pref-scihub-mirrors-placeholder"
              rows={3}
            />
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
