/**
 * ChatSection — ui.globeAnimated + clear/export history 两个 action。
 * 消费时机：A 类。action 走 host bridge chat.clearAllHistory / exportAllHistory。
 */
import { Card } from "@/components/ui/card";
import React, { useCallback } from "react";
import { getString } from "../../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "../shared/SectionHeader";
import { ToggleField } from "../shared/PrefFields";
import { hubRequest } from "../../../../utils/hubBridge";
import { toErrorMessage } from "../../../../utils/error";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/toast";
import { TrashIconSvg, DownloadIconSvg } from "../../../../utils/icons";
import Button from "@/components/ui/button";
import { ICON } from "../../../../utils/iconSizes";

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
        <SettingsSectionHeader
          title={getString("hub-settings-section-chat")}
          desc={getString("hub-settings-desc-chat")}
        />
        <Card className="hub-settings-card">
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="ui.globeAnimated"
              labelKey="pref-ui-globe-animated-label"
              defaultValue
            />
          </div>
        </Card>
        <Card className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-chat-data")}
          </div>
          <div className="hub-settings-card-body">
            <div className="hub-settings-actions">
              <Button variant="ghost" size="sm" onClick={handleExport}>
                <DownloadIconSvg size={ICON.base} />
                {getString("pref-chat-export-history")}
              </Button>
              <Button variant="destructive" size="sm" onClick={handleClear}>
                <TrashIconSvg size={ICON.base} />
                {getString("pref-chat-clear-history")}
              </Button>
            </div>
          </div>
        </Card>
      </section>
    </ErrorBoundary>
  );
}
