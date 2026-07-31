/**
 * OpenDataLoaderPdfSection — pdfParser.opendataloader.* 字段（兼容旧 pref key）。
 *
 * 消费时机细分：
 *  - 大部分字段（timeout/table/returnImages/useStructTree）：
 *    A 类，OpenDataLoaderPdfClient.loadConfig 每次解析时读 → 走 setGlobalParam（默认）
 *  - pdfParser.opendataloader.autoWatch：B 类，进 AutoAnalyzer.config 缓存 → 走 setAutoAnalyzerParam
 *
 * 之前所有字段都走 setAutoAnalyzerParam 触发多余 reload，已精化：只 autoWatch 走专用路径。
 * 注：原生 XHTML 没暴露 autoWatch UI，Hub 也不暴露（避免误改），但保留 pref 写入路径注释。
 */
import React, { useCallback, useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "../../ui/ErrorBoundary";
import { ToggleField, NumberField, SelectField } from "./PrefFields";
import { hubRequest } from "../../../utils/hubBridge";
import { toErrorMessage } from "../../../utils/error";
import { useToast } from "../../ui/Toast";

interface JavaStatus {
  ready: boolean;
  version?: string;
  managed?: boolean;
  error?: string;
}

/**
 * Java runtime status indicator + install/recheck controls.
 *
 * Calls `settings.javaRuntime.status` on mount and on demand; if no usable
 * Java is found, offers a one-click install that downloads a portable Temurin
 * JRE into the user data dir (no admin rights needed). This is what makes the
 * "Translate & Split" feature work out of the box even on Java-less machines.
 */
function JavaRuntimeStatus(): React.ReactElement {
  const toast = useToast();
  const [status, setStatus] = useState<JavaStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);

  const refresh = useCallback(async () => {
    setChecking(true);
    try {
      const s = await hubRequest<JavaStatus>("settings.javaRuntime.status");
      setStatus(s);
    } catch (e) {
      setStatus({ ready: false, error: toErrorMessage(e, String(e)) });
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const install = useCallback(async () => {
    setInstalling(true);
    try {
      const r = await hubRequest<{ success: boolean; error?: string }>(
        "settings.javaRuntime.install",
      );
      if (r?.success) {
        toast.success(getString("prefs-java-runtime-installed-ok"));
      } else {
        toast.error(
          getString("prefs-java-runtime-install-failed") +
            (r?.error ? `: ${r.error}` : ""),
        );
      }
      await refresh();
    } catch (e) {
      toast.error(toErrorMessage(e, String(e)));
    } finally {
      setInstalling(false);
    }
  }, [refresh, toast]);

  const ok = !!status?.ready;
  const statusText = checking
    ? getString("prefs-java-runtime-checking")
    : ok
      ? getString("prefs-java-runtime-ready", {
          args: { version: status?.version || "?" },
        })
      : getString("prefs-java-runtime-not-found");

  return (
    <div className="hub-settings-form-row">
      <span className="hub-settings-form-label">
        {getString("prefs-java-runtime-status-label")}
        <span className="hub-settings-form-desc">{statusText}</span>
      </span>
      <div className="hub-settings-java-runtime-actions">
        <button
          type="button"
          className="hub-settings-form-button"
          onClick={install}
          disabled={ok || installing || checking}
          title={getString("prefs-java-runtime-download")}
        >
          {installing
            ? getString("prefs-java-runtime-installing")
            : getString("prefs-java-runtime-download")}
        </button>
        <button
          type="button"
          className="hub-settings-form-button hub-settings-form-button--ghost"
          onClick={refresh}
          disabled={installing || checking}
        >
          {getString("prefs-java-runtime-recheck")}
        </button>
      </div>
    </div>
  );
}

export function OpenDataLoaderPdfSection(): React.ReactElement {
  // autoWatch 字段进 AutoAnalyzer 缓存，必须走 reload 路径；其他字段实时读走默认 setGlobalParam。
  // 注：原生 XHTML 没暴露 autoWatch UI，Hub 也不暴露（避免误改），但保留 pref 写入路径注释。
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-opendataloader-pdf">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("pref-model-tab-opendataloader-pdf")}
          </h2>
        </header>
        <p className="hub-settings-view-desc">
          {getString("prefs-opendataloader-pdf-desc")}
        </p>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="pdfParser.opendataloader.enabled"
              labelKey="prefs-opendataloader-pdf-enable"
            />
            <NumberField
              prefKey="pdfParser.opendataloader.timeout"
              labelKey="prefs-opendataloader-pdf-timeout"
              defaultValue={300}
              min={30}
              max={600}
              step={10}
            />
            <SelectField
              prefKey="pdfParser.opendataloader.tableEnable"
              labelKey="prefs-opendataloader-pdf-table"
              defaultValue="default"
              options={[
                {
                  value: "default",
                  label:
                    getString("prefs-opendataloader-pdf-table-default") ||
                    "Default",
                },
                {
                  value: "cluster",
                  label:
                    getString("prefs-opendataloader-pdf-table-cluster") ||
                    "Cluster (better detection)",
                },
              ]}
            />
            <ToggleField
              prefKey="pdfParser.opendataloader.returnImages"
              labelKey="prefs-opendataloader-pdf-images"
            />
            <JavaRuntimeStatus />
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
