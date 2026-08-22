/**
 * PdfDownloadSection — pdfDownload.batchWorkers + institutional.* (3 组登录)。
 *
 * 消费时机：A 类（prefPdfDownload 每次按钮回调和 servicesInit 启动恢复读）。
 *
 * 三组机构登录（WebVPN/CARSI/EZproxy）：每组含一个 text 字段 + 登录/登出按钮 + 状态。
 * 登录态通过 institutional.isLoggedIn bridge 拉取，登录/登出走 institutional.login/logout。
 * 注意：institutionalManager.startLogin 会打开浏览器登录页，用户操作完返回 success。
 */
import { Card } from "@/components/ui/card";
import React, { useCallback, useEffect, useState } from "react";
import { getString } from "../../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "../shared/SectionHeader";
import { NumberField, TextField } from "../shared/PrefFields";
import { hubRequest } from "../../../../utils/hubBridge";
import { toErrorMessage } from "../../../../utils/error";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { prefsGetDynamic } from "../../../../utils/prefsHelpers";
import Button from "@/components/ui/button";

type InstitutionalType = "webvpn" | "carsi" | "ezproxy";

interface InstitutionalGroup {
  type: InstitutionalType;
  fieldKey: string;
  loginLabelKey: string;
  logoutLabelKey: string;
  /** 读 pref 时的 prefKey。 */
  prefKey: string;
}

const GROUPS: InstitutionalGroup[] = [
  {
    type: "webvpn",
    fieldKey: "pref-institutional-webvpn-school-label",
    loginLabelKey: "pref-institutional-webvpn-login",
    logoutLabelKey: "pref-institutional-webvpn-logout",
    prefKey: "institutional.webvpn.school",
  },
  {
    type: "carsi",
    fieldKey: "pref-institutional-carsi-idp-label",
    loginLabelKey: "pref-institutional-carsi-login",
    logoutLabelKey: "pref-institutional-carsi-logout",
    prefKey: "institutional.carsi.idp",
  },
  {
    type: "ezproxy",
    fieldKey: "pref-institutional-ezproxy-url-label",
    loginLabelKey: "pref-institutional-ezproxy-login",
    logoutLabelKey: "pref-institutional-ezproxy-logout",
    prefKey: "institutional.ezproxy.url",
  },
];

export function PdfDownloadSection(): React.ReactElement {
  const toast = useToast();
  const confirm = useConfirm();
  const [loggedIn, setLoggedIn] = useState<Record<InstitutionalType, boolean>>({
    webvpn: false,
    carsi: false,
    ezproxy: false,
  });
  const [working, setWorking] = useState<InstitutionalType | null>(null);

  // 拉登录态
  const refreshLoginState = useCallback(async () => {
    const [w, c, e] = await Promise.all([
      hubRequest<boolean>("institutional.isLoggedIn", { type: "webvpn" }),
      hubRequest<boolean>("institutional.isLoggedIn", { type: "carsi" }),
      hubRequest<boolean>("institutional.isLoggedIn", { type: "ezproxy" }),
    ]);
    setLoggedIn({ webvpn: !!w, carsi: !!c, ezproxy: !!e });
  }, []);

  useEffect(() => {
    refreshLoginState();
  }, [refreshLoginState]);

  const handleLogin = useCallback(
    async (group: InstitutionalGroup) => {
      setWorking(group.type);
      try {
        const webvpnSchool = String(
          (await prefsGetDynamic("institutional.webvpn.school")) ?? "",
        );
        const carsiIdp = String(
          (await prefsGetDynamic("institutional.carsi.idp")) ?? "",
        );
        const ezproxyUrl = String(
          (await prefsGetDynamic("institutional.ezproxy.url")) ?? "",
        );
        const res = await hubRequest<{ success: boolean; reason?: string }>(
          "institutional.login",
          { type: group.type, webvpnSchool, carsiIdp, ezproxyUrl },
        );
        if (res?.success) {
          toast.success(getString("hub-settings-instutional-status-in"));
          await refreshLoginState();
        } else {
          toast.warning(
            getString("hub-settings-instutional-login-failed", {
              reason: res?.reason || "",
            }),
          );
        }
      } catch (e) {
        toast.error(toErrorMessage(e, getString("hub-settings-login-failed")));
      } finally {
        setWorking(null);
      }
    },
    [toast, refreshLoginState],
  );

  const handleLogout = useCallback(
    async (group: InstitutionalGroup) => {
      const ok = await confirm({
        title: getString(`pref-institutional-${group.type}-title`),
        message: getString("hub-settings-institutional-logout-confirm"),
        danger: true,
        confirmLabel: getString(group.logoutLabelKey),
      });
      if (!ok) return;
      setWorking(group.type);
      try {
        const webvpnSchool = String(
          (await prefsGetDynamic("institutional.webvpn.school")) ?? "",
        );
        const carsiIdp = String(
          (await prefsGetDynamic("institutional.carsi.idp")) ?? "",
        );
        const ezproxyUrl = String(
          (await prefsGetDynamic("institutional.ezproxy.url")) ?? "",
        );
        await hubRequest("institutional.logout", {
          type: group.type,
          webvpnSchool,
          carsiIdp,
          ezproxyUrl,
        });
        toast.success(getString("hub-settings-instutional-status-out"));
        await refreshLoginState();
      } catch (e) {
        toast.error(toErrorMessage(e, getString("hub-settings-logout-failed")));
      } finally {
        setWorking(null);
      }
    },
    [confirm, toast, refreshLoginState],
  );

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-pdf-download">
        <SettingsSectionHeader
          title={getString("hub-settings-section-pdf-download")}
          desc={getString("hub-settings-desc-pdf-download")}
        />

        <Card className="hub-settings-card">
          <div className="hub-settings-card-body">
            <NumberField
              prefKey="pdfDownload.batchWorkers"
              labelKey="pref-pdf-download-batch-workers-label"
              defaultValue={5}
              min={1}
              max={20}
              step={1}
            />
          </div>
        </Card>

        <Card className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-section-institutional")}
          </div>
          <div className="hub-settings-card-body">
            {GROUPS.map((group) => {
              const isIn = loggedIn[group.type];
              return (
                <div className="hub-institutional-row" key={group.type}>
                  <TextField
                    prefKey={group.prefKey}
                    labelKey={group.fieldKey}
                  />
                  <div className="hub-institutional-actions">
                    {isIn ? (
                      <span className="hub-following-status is-ok">
                        <span className="hub-following-status-dot" aria-hidden="true" />
                        {getString("hub-settings-instutional-status-in")}
                      </span>
                    ) : (
                      <span className="hub-following-status is-inactive">
                        {getString("hub-settings-instutional-status-out")}
                      </span>
                    )}
                    {!isIn ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={working === group.type}
                        onClick={() => handleLogin(group)}
                      >
                        {getString(group.loginLabelKey)}
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={working === group.type}
                        onClick={() => handleLogout(group)}
                      >
                        {getString(group.logoutLabelKey)}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </section>
    </ErrorBoundary>
  );
}
