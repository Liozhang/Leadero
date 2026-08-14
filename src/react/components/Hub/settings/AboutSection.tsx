/**
 * AboutSection — 关于 Leadero（静态信息展示）。
 *
 * 不读 pref（之前误用 advanced.version，该 pref 不存在），改为从 host 通过
 * 通用 prefs.getDynamic('advanced.version') 尝试读，失败则只显示静态文案。
 * 版本号在 HomePane 已展示，这里仅作信息冗余，不强制。
 */
import React, { useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { hubRequest } from "../../../utils/hubBridge";

export function AboutSection(): React.ReactElement {
  const [version, setVersion] = useState<string>("");

  useEffect(() => {
    // 尝试读 advanced.version（若未来注册）；失败不阻塞 UI。
    hubRequest<string>("prefs.getDynamic", { key: "advanced.version" })
      .then((v) => {
        if (v) setVersion(String(v));
      })
      .catch(() => {
        /* 静默：版本号是次要信息 */
      });
  }, []);

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-about">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">Leadero</h2>
        </header>
        <p className="hub-settings-view-desc">
          {getString("hub-settings-desc-about")}
        </p>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <p className="hub-settings-about-desc">
              {getString("hub-brand-sub") || "Leadero"}
            </p>
            {version && (
              <p className="hub-settings-about-version">v{version}</p>
            )}
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
