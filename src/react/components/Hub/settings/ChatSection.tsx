/**
 * ChatSection — ui.globeAnimated + clear/export history 两个 action。
 * 消费时机：A 类。action 走 host bridge chat.clearAllHistory / exportAllHistory。
 */
import React, { useCallback } from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { ToggleField } from "./PrefFields";
import { hubRequest } from "../../../utils/hubBridge";
import { toErrorMessage } from "../../../utils/error";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { TrashIconSvg, DownloadIconSvg } from "../../../utils/icons";
import Button from "@/components/ui/button";

export function ChatSection(): React.ReactElement {
  const confirm = useConfirm();
  const toast = useToast();

  const handleClear = useCallback(async () => {
    const ok = await confirm({
      title: getString("hub-settings-section-chat"),
      message: getString("pref-chat-clear-confirm"),
      danger: true,
      confirmLabel: getString("pref-chat-clear-history"),
    });
    if (!ok) return;
    try {
      await hubRequest("chat.clearAllHistory");
      toast.success(getString("hub-settings-cleared"));
    } catch (e) {
      toast.error(toErrorMessage(e, getString("ux3-settings-clear-failed")));
    }
  }, [confirm, toast]);

  const handleExport = useCallback(async () => {
    try {
      const res = await hubRequest<{
        success: boolean;
        path?: string;
        cancelled?: boolean;
      }>("chat.exportAllHistory");
      if (res?.success && res.path) {
        toast.success(getString("hub-settings-exported", { path: res.path }));
      } else if (res?.cancelled) {
        toast.info(getString("hub-settings-export-cancelled"));
      }
    } catch (e) {
      toast.error(toErrorMessage(e, getString("ux3-settings-export-failed")));
    }
  }, [toast]);

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-chat">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("hub-settings-section-chat")}
          </h2>
        </header>
        <p className="hub-settings-view-desc">
          {getString("hub-settings-desc-chat")}
        </p>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="ui.globeAnimated"
              labelKey="pref-ui-globe-animated-label"
              defaultValue
            />
          </div>
        </div>
        <div className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-section-chat")}
          </div>
          <div className="hub-settings-card-body">
            <div className="hub-settings-actions">
              <Button variant="outline" size="sm" onClick={handleExport}>
                <DownloadIconSvg size={14} />
                {getString("pref-chat-export-history")}
              </Button>
              <Button variant="outline" size="sm" onClick={handleClear}>
                <TrashIconSvg size={14} />
                {getString("pref-chat-clear-history")}
              </Button>
            </div>
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
