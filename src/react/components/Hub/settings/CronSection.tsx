/**
 * CronSection — cron.enabled + cron.pollInterval.
 *
 * 消费时机：A 类（CronScheduler.start/stop 每次读 cron.enabled；
 * setInterval 用 cron.pollInterval）。
 */
import React from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "../../ui/ErrorBoundary";
import { ToggleField, NumberField } from "./PrefFields";
import { CronManagerPanel } from "../CronManagerPanel";

export function CronSection(): React.ReactElement {
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-cron">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("pref-cron-title")}
          </h2>
        </header>
        <p className="hub-settings-view-desc">
          {getString("pref-cron-desc")}
        </p>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="cron.enabled"
              labelKey="pref-cron-enabled"
            />
            <NumberField
              prefKey="cron.pollInterval"
              labelKey="pref-cron-poll-interval"
              defaultValue={60000}
              min={1000}
              max={3600000}
              step={1000}
            />
          </div>
        </div>
        {/* Task management (replaces standalone cron dialog) */}
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <CronManagerPanel />
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
