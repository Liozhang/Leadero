/**
 * AutomationPane — Hub top-level tab for cron jobs and custom trackers.
 *
 * Replaces the former Settings > Automation entries (cron / custom-trackers).
 * Hosts two sub-tabs: Cron Manager and Custom Trackers, each backed by the
 * same self-contained panel components that previously lived inside Settings.
 *
 * @module react/components/Hub/AutomationPane
 */

import React, { useState } from "react";
import { getString } from "../../utils/locale";
import ErrorBoundary from "../ui/ErrorBoundary";
import { TabBar } from "../ui/tabs";
import { ToggleField, NumberField } from "./settings/PrefFields";
import { CronManagerPanel } from "./CronManagerPanel";
import { CustomTrackersSection } from "./settings/CustomTrackersSection";
import { useKeepAlive } from "../../hooks/useKeepAlive";

type AutomationSubTab = "cron" | "trackers";

export function AutomationPane({
  isActive,
}: {
  isActive?: boolean;
}): React.ReactElement {
  const [subTab, setSubTab] = useState<AutomationSubTab>("cron");
  const { mounted } = useKeepAlive<AutomationSubTab>(subTab);

  return (
    <ErrorBoundary>
      <div className="hub-automation-pane">
        {/* Sub-tabs */}
        <div className="hub-automation-tabs">
          <TabBar
            variant="underline"
            activeId={subTab}
            onChange={(id) => setSubTab(id as AutomationSubTab)}
            tabs={[
              {
                id: "cron",
                label: getString("cron-panel-title"),
              },
              {
                id: "trackers",
                label: getString("hub-settings-section-custom-trackers"),
              },
            ]}
            ariaLabel={getString("cron-panel-title")}
          />
        </div>

        {/* Cron prefs — only relevant on the cron sub-tab */}
        {subTab === "cron" && (
          <div className="hub-automation-prefs">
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
        )}

        {/* Panel content — keep-alive：切换不卸载，保留各面板内部 state。
         * 与 BrainPane/FollowingPane/SearchPane 的 slot 约定一致。 */}
        <div className="hub-automation-content">
          {mounted.has("cron") && (
            <div className={subTab === "cron" ? "" : " hidden"}>
              <CronManagerPanel />
            </div>
          )}
          {mounted.has("trackers") && (
            <div className={subTab === "trackers" ? "" : " hidden"}>
              <CustomTrackersSection />
            </div>
          )}
        </div>
      </div>
    </ErrorBoundary>
  );
}
