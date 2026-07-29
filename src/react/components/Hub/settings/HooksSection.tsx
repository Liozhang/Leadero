/**
 * HooksSection — hooks.config (JSON).
 *
 * 消费时机：A 类（HookManager.getHooks/saveHooks 每次读）。
 */
import React from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "../../ui/ErrorBoundary";
import { TextAreaField } from "./PrefFields";

export function HooksSection(): React.ReactElement {
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-hooks">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("pref-hooks-title")}
          </h2>
        </header>
        <p className="hub-settings-view-desc">
          {getString("pref-hooks-desc")}
        </p>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <TextAreaField
              prefKey="hooks.config"
              labelKey="pref-hooks-config"
              placeholderKey="pref-hooks-placeholder"
              rows={8}
              jsonValidate
            />
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
