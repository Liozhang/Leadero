/**
 * OpenDataLoaderPdfSection — PDF parsing engine configuration.
 *
 * Dual-backend UI: lets users choose between OpenDataLoader (local Java) and
 * MinerU (remote cloud API or local deployment). Supports priority + fallback:
 * the primary engine is tried first; on infrastructure errors, the other
 * engine is used as fallback automatically.
 */
import React, { useCallback, useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { ToggleField, NumberField, SelectField, TextField } from "./PrefFields";
import { usePref } from "../../../hooks/usePref";
import { hubRequest } from "../../../utils/hubBridge";
import { toErrorMessage } from "../../../utils/error";
import { useToast } from "@/components/ui/Toast";
import Button from "@/components/ui/button";

// ─── Java runtime status (existing) ──────────────────────────────────────

interface JavaStatus {
  ready: boolean;
  version?: string;
  managed?: boolean;
  error?: string;
}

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
        <Button
          variant="outline"
          size="sm"
          onClick={install}
          disabled={ok || installing || checking}
          tooltip={getString("prefs-java-runtime-download")}
        >
          {installing
            ? getString("prefs-java-runtime-installing")
            : getString("prefs-java-runtime-download")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={refresh}
          disabled={installing || checking}
        >
          {getString("prefs-java-runtime-recheck")}
        </Button>
      </div>
    </div>
  );
}

// ─── MinerU health check ─────────────────────────────────────────────────

interface MinerUStatus {
  healthy: boolean;
  mode: string;
  version?: string;
  quotaUsedToday?: number;
  error?: string;
}

function MinerUHealthCheck(): React.ReactElement {
  const toast = useToast();
  const [status, setStatus] = useState<MinerUStatus | null>(null);
  const [testing, setTesting] = useState(false);
  const [mode] = usePref<string>("pdfParser.mineru.mode", "cloud");
  const [token] = usePref<string>("pdfParser.mineru.apiToken", "");
  const [serverUrl] = usePref<string>(
    "pdfParser.mineru.serverUrl",
    "http://127.0.0.1:8000",
  );

  // Quota lives in a JSON state file (not a pref) — pull via RPC, refresh
  // after each health test (a parse increments it server-side regardless).
  const [quotaUsed, setQuotaUsed] = useState(0);
  const refreshQuota = useCallback(async () => {
    try {
      const q = await hubRequest<{ usedToday: number }>("settings.mineru.quota");
      setQuotaUsed(q?.usedToday ?? 0);
    } catch {
      /* informational only */
    }
  }, []);
  useEffect(() => {
    void refreshQuota();
  }, [refreshQuota]);

  const test = useCallback(async () => {
    setTesting(true);
    try {
      const r = await hubRequest<MinerUStatus>("settings.mineruHealth.check");
      setStatus(r);
      if (r?.healthy) {
        toast.success(getString("prefs-mineru-test-ok"));
      } else {
        toast.error(
          getString("prefs-mineru-test-fail") + (r?.error ? `: ${r.error}` : ""),
        );
      }
      await refreshQuota();
    } catch (e) {
      setStatus({ healthy: false, mode, error: toErrorMessage(e, String(e)) });
      toast.error(toErrorMessage(e, getString("prefs-mineru-test-fail")));
    } finally {
      setTesting(false);
    }
  }, [mode, toast, refreshQuota]);

  return (
    <>
      <div className="hub-settings-form-row">
        <Button
          variant="outline"
          size="sm"
          onClick={test}
          disabled={testing}
        >
          {testing
            ? getString("prefs-mineru-testing")
            : getString("prefs-mineru-test")}
        </Button>
        {status && (
          <span className="hub-settings-form-desc" style={{ marginLeft: "0.5rem" }}>
            {status.healthy
              ? (mode === "cloud"
                  ? `✓ ${getString("prefs-mineru-health-online")}`
                  : `✓ ${getString("prefs-mineru-health-online")}${status.version ? ` v${status.version}` : ""}`)
              : `✗ ${status.error || getString("prefs-mineru-health-offline")}`}
          </span>
        )}
      </div>
      {mode === "cloud" && (
        <div className="hub-settings-form-row">
          <span className="hub-settings-form-desc">
            {getString("prefs-mineru-quota", {
              args: { used: String(quotaUsed) },
            })}
          </span>
        </div>
      )}
      <div className="hub-settings-form-row">
        <span className="hub-settings-form-desc">
          {mode === "cloud"
            ? getString("prefs-mineru-privacy-cloud")
            : getString("prefs-mineru-privacy-local")}
        </span>
      </div>
    </>
  );
}

// ─── Main section ────────────────────────────────────────────────────────

export function OpenDataLoaderPdfSection(): React.ReactElement {
  const [backend] = usePref<string>("pdfParser.backend", "opendataloader");
  const [mineruMode] = usePref<string>("pdfParser.mineru.mode", "cloud");
  const isMineru = backend === "mineru";

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-opendataloader-pdf">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("pref-model-tab-opendataloader-pdf")}
          </h2>
        </header>
        <p className="hub-settings-view-desc">
          {getString("prefs-pdf-backend-desc")}
        </p>

        {/* ── Backend priority + fallback ── */}
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <SelectField
              prefKey="pdfParser.backend"
              labelKey="prefs-pdf-backend-priority"
              defaultValue="opendataloader"
              options={[
                {
                  value: "opendataloader",
                  label: getString("prefs-pdf-backend-opendataloader"),
                },
                {
                  value: "mineru",
                  label: getString("prefs-pdf-backend-mineru"),
                },
              ]}
            />
            <ToggleField
              prefKey="pdfParser.backendFallback"
              labelKey="prefs-pdf-backend-fallback"
              descKey="prefs-pdf-backend-fallback-desc"
              defaultValue={true}
            />
          </div>
        </div>

        {/* ── OpenDataLoader config ── */}
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <h3 className="hub-settings-card-title">
              {getString("prefs-pdf-section-opendataloader")}
            </h3>
            <ToggleField
              prefKey="pdfParser.opendataloader.enabled"
              labelKey="prefs-opendataloader-pdf-enable"
              disabled={isMineru}
            />
            <NumberField
              prefKey="pdfParser.opendataloader.timeout"
              labelKey="prefs-opendataloader-pdf-timeout"
              defaultValue={300}
              min={30}
              max={600}
              step={10}
              disabled={isMineru}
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
                    "Cluster",
                },
              ]}
              disabled={isMineru}
            />
            <JavaRuntimeStatus />
          </div>
        </div>

        {/* ── MinerU config ── */}
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <h3 className="hub-settings-card-title">
              {getString("prefs-pdf-section-mineru")}
            </h3>

            {/* Mode: cloud vs local */}
            <SelectField
              prefKey="pdfParser.mineru.mode"
              labelKey="prefs-mineru-mode"
              defaultValue="cloud"
              options={[
                {
                  value: "cloud",
                  label: getString("prefs-mineru-mode-cloud"),
                },
                {
                  value: "local",
                  label: getString("prefs-mineru-mode-local"),
                },
              ]}
              disabled={!isMineru && backend !== "opendataloader"}
            />

            {/* Cloud-specific fields */}
            {mineruMode === "cloud" && (
              <TextField
                prefKey="pdfParser.mineru.apiToken"
                labelKey="prefs-mineru-api-token"
                placeholderKey="prefs-mineru-api-token-placeholder"
                password
                width="full"
              />
            )}

            {/* Local-specific fields */}
            {mineruMode === "local" && (
              <TextField
                prefKey="pdfParser.mineru.serverUrl"
                labelKey="prefs-mineru-server-url"
                defaultValue="http://127.0.0.1:8000"
                width="full"
              />
            )}

            {/* Shared fields */}
            <SelectField
              prefKey="pdfParser.mineru.model"
              labelKey="prefs-mineru-model"
              defaultValue="vlm"
              options={[
                {
                  value: "vlm",
                  label: getString("prefs-mineru-model-vlm"),
                },
                {
                  value: "pipeline",
                  label: getString("prefs-mineru-model-pipeline"),
                },
              ]}
            />
            <SelectField
              prefKey="pdfParser.mineru.language"
              labelKey="prefs-mineru-language"
              defaultValue="en"
              options={[
                { value: "en", label: "English" },
                { value: "ch", label: "中文" },
                { value: "japan", label: "日本語" },
                { value: "korean", label: "한국어" },
              ]}
            />

            <MinerUHealthCheck />
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
