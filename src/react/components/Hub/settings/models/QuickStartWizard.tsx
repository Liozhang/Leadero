/**
 * QuickStartWizard — single-screen first-run setup.
 *
 * Collapses the provider → model → feature-assignment architecture into one
 * guided flow so a fresh install reaches a working chat in one screen
 * (market baseline: zotero-gpt/Aria ask for exactly one key).
 *
 * Finish writes ALL of: provider (with key), model, and the chat AND agent
 * feature assignments — the pair AgentEngine actually resolves (it hard-codes
 * feature "agent" regardless of chat mode), eliminating the old trap where
 * configuring only chat left agent mode throwing raw errors.
 *
 * Rendered by AiModelsSection in place of the providers empty state.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getString } from "../../../../utils/locale";
import { hubRequest } from "../../../../utils/hubBridge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { safeDebug } from "../../../../../utils/logger";
import { OAUTH_KEY_ACQUISITION_IDS } from "./aiModelsTypes";

interface PresetProvider {
  id: string;
  name: string;
  adapter: string;
  baseUrl: string;
  authMode: string;
  recommendedModels: string[];
}

export function QuickStartWizard({
  onDone,
}: {
  /** Notify parent to refresh provider/model lists after completion. */
  onDone?: () => void;
}): React.ReactElement {
  const toast = useToast();
  const [presets, setPresets] = useState<PresetProvider[]>([]);
  // preset 拉取已结束（成功或失败）。加载中不显示"加载失败"，避免闪错。
  const [presetsLoaded, setPresetsLoaded] = useState(false);
  const [providerId, setProviderId] = useState<string>("");
  const [apiKey, setApiKey] = useState("");
  const [modelId, setModelId] = useState("");
  const [busy, setBusy] = useState<"test" | "finish" | "signin" | null>(null);
  const [tested, setTested] = useState<boolean>(false);
  const [oauthStatus, setOAuthStatus] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await hubRequest<PresetProvider[]>(
          "config.getPresetProviders",
        );
        if (!cancelled) {
          setPresets(list ?? []);
          if (list?.length) setProviderId(list[0].id);
        }
      } catch (e) {
        safeDebug("[Leadero] QuickStartWizard: " + e);
        /* empty preset list → custom path still usable */
      } finally {
        if (!cancelled) setPresetsLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // preset 列表为空（RPC 失败或确实无预设）→ 测试/完成不可走 preset 路径，
  // 之前静默（点"测试"误提示"请填 key"、点"完成"无响应）（修 UX-L16）。
  const presetsFailed = presetsLoaded && presets.length === 0;

  const selected = useMemo(
    () => presets.find((p) => p.id === providerId) ?? null,
    [presets, providerId],
  );

  // OAuth presets (Copilot / Codex device flow, HuggingFace loopback) sign in
  // with the user's account instead of an API key. The host maps presets
  // without authMode to "api_key", so this covers every key-based provider.
  const isOAuth = !!selected && selected.authMode !== "api_key";

  // Key-based presets that can ALSO fetch their key via OAuth sign-in
  // (OpenRouter's OAuth product is a permanent API key).
  const supportsOAuthKey =
    !!selected && OAUTH_KEY_ACQUISITION_IDS.has(selected.id);

  // On mount and whenever the selected preset changes, ask the host whether
  // the OAuth account is already signed in. A logged-in account is treated as
  // the passed gate (equivalent to a successful connection test).
  useEffect(() => {
    if (!isOAuth || !selected) {
      setOAuthStatus(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const status = await hubRequest<{ loggedIn: boolean }>(
          "auth.getOAuthStatus",
          { providerId: selected.id },
        );
        if (cancelled) return;
        const loggedIn = !!status?.loggedIn;
        setOAuthStatus(loggedIn);
        if (loggedIn) setTested(true);
      } catch (e) {
        safeDebug("[Leadero] QuickStartWizard: " + e);
        if (!cancelled) setOAuthStatus(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOAuth, selected]);

  const ensureProvider = useCallback(async () => {
    if (!selected) throw new Error("wizard-no-provider");
    // Upsert provider with the pasted key (idempotent for retries).
    await hubRequest("config.updateProvider", {
      id: selected.id,
      name: selected.name,
      adapter: selected.adapter,
      baseUrl: selected.baseUrl,
      apiKey: isOAuth ? "" : apiKey,
      isPreset: true,
      authMode: selected.authMode,
      recommendedModels: selected.recommendedModels,
    });
    return selected.id;
  }, [apiKey, isOAuth, selected]);

  // Kicks off the OAuth device flow. The host opens a dialog and the promise
  // resolves once the flow completes; afterwards we re-check sign-in status.
  const handleLogin = useCallback(async () => {
    if (!selected) return;
    setBusy("signin");
    try {
      await hubRequest("auth.loginOAuth", { providerId: selected.id });
      const status = await hubRequest<{ loggedIn: boolean }>(
        "auth.getOAuthStatus",
        { providerId: selected.id },
      );
      const loggedIn = !!status?.loggedIn;
      setOAuthStatus(loggedIn);
      if (loggedIn) {
        setTested(true);
        toast.success(getString("hub-wizard-test-ok"));
      }
    } catch (e) {
      toast.error(String((e as Error)?.message || e));
    } finally {
      setBusy(null);
    }
  }, [selected, toast]);

  // OAuth key acquisition (OpenRouter): the host exchanges the code for a
  // permanent API key and writes it into the provider. We sync it into the
  // wizard's local state so a later ensureProvider() doesn't overwrite it
  // with the (empty) input value. A silent no-op means the user cancelled.
  const handleOAuthKeyLogin = useCallback(async () => {
    if (!selected) return;
    setBusy("signin");
    try {
      await hubRequest("auth.loginOAuth", { providerId: selected.id });
      const status = await hubRequest<{ loggedIn: boolean }>(
        "auth.getOAuthStatus",
        { providerId: selected.id },
      );
      if (!status?.loggedIn) return;
      const rows = await hubRequest<
        { id: string; apiKey: string }[]
      >("config.getAllProvidersFull");
      const key = rows?.find((r) => r.id === selected.id)?.apiKey ?? "";
      if (key) {
        setApiKey(key);
        setTested(true);
        toast.success(getString("hub-wizard-openrouter-signin-done"));
      } else {
        toast.error(getString("hub-wizard-openrouter-signin-missing"));
      }
    } catch (e) {
      toast.error(String((e as Error)?.message || e));
    } finally {
      setBusy(null);
    }
  }, [selected, toast]);

  const handleTest = useCallback(async () => {
    // OAuth providers have no API key to validate; the host signals this by
    // returning { skipped: true, reason: "oauth" }. In that case the real
    // gate is the OAuth sign-in status.
    if (isOAuth) {
      if (!selected) return;
      setBusy("test");
      try {
        const pid = await ensureProvider();
        const res = await hubRequest<{
          success: boolean;
          skipped?: boolean;
          reason?: string;
          error?: string;
        }>("provider.testConnection", { providerId: pid });
        if (res?.skipped && res?.reason === "oauth") {
          const status = await hubRequest<{ loggedIn: boolean }>(
            "auth.getOAuthStatus",
            { providerId: pid },
          );
          if (status?.loggedIn) {
            setOAuthStatus(true);
            setTested(true);
            toast.success(getString("hub-wizard-test-ok"));
          } else {
            setOAuthStatus(false);
            toast.error(getString("hub-wizard-oauth-hint"));
          }
        } else if (res?.success) {
          setTested(true);
          toast.success(getString("hub-wizard-test-ok"));
        } else {
          toast.error(res?.error || getString("hub-wizard-test-fail"));
        }
      } catch (e) {
        toast.error(String((e as Error)?.message || e));
      } finally {
        setBusy(null);
      }
      return;
    }
    if (!selected || !apiKey.trim()) {
      toast.error(getString("hub-wizard-key-required"));
      return;
    }
    setBusy("test");
    try {
      const pid = await ensureProvider();
      const res = await hubRequest<{ success: boolean; error?: string }>(
        "provider.testConnection",
        { providerId: pid },
      );
      if (res?.success) {
        setTested(true);
        toast.success(getString("hub-wizard-test-ok"));
      } else {
        toast.error(res?.error || getString("hub-wizard-test-fail"));
      }
    } catch (e) {
      toast.error(String((e as Error)?.message || e));
    } finally {
      setBusy(null);
    }
  }, [apiKey, ensureProvider, isOAuth, selected, toast]);

  const handleFinish = useCallback(async () => {
    if (!selected) {
      // preset 未加载时之前静默 return（修 UX-L16）——现在给出明确提示
      toast.error(getString("ux3-model-wizard-presets-failed"));
      return;
    }
    if (!modelId.trim()) {
      toast.error(getString("hub-wizard-model-required"));
      return;
    }
    setBusy("finish");
    try {
      const pid = await ensureProvider();
      const added = await hubRequest<{ success: boolean; id: string }>(
        "config.addModel",
        {
          providerId: pid,
          modelId: modelId.trim(),
          name: modelId.trim(),
          capabilities: ["chat", "agent"],
        },
      );
      const addedId = added?.id;
      if (!addedId) throw new Error("model-create-failed");
      // Assign BOTH features: AgentEngine resolves "agent" even in chat mode.
      await hubRequest("settings.setFeatureModel", {
        feature: "chat",
        modelId: addedId,
      });
      await hubRequest("settings.setFeatureModel", {
        feature: "agent",
        modelId: addedId,
      });
      toast.success(getString("hub-wizard-done"));
      onDone?.();
    } catch (e) {
      toast.error(String((e as Error)?.message || e));
    } finally {
      setBusy(null);
    }
  }, [ensureProvider, modelId, onDone, selected, toast]);

  return (
    <div className="hub-wizard">
      <h3 className="hub-wizard-title">{getString("hub-wizard-title")}</h3>
      <p className="hub-wizard-sub">{getString("hub-wizard-sub")}</p>

      <label className="hub-wizard-field">
        <span className="hub-wizard-label">
          {getString("hub-wizard-provider")}
        </span>
        <Select
          ariaLabel={getString("hub-wizard-provider")}
          value={providerId}
          onChange={(v) => {
            setProviderId(v);
            setTested(false);
          }}
          options={presets.map((p) => ({ value: p.id, label: p.name }))}
        />
      </label>

      {/* preset 加载失败提示（修 UX-L16）：之前空 select 误导用户 */}
      {presetsFailed && (
        <div className="hub-wizard-hint" role="alert">
          {getString("ux3-model-wizard-presets-failed")}
        </div>
      )}

      {isOAuth ? (
        <div className="hub-wizard-actions">
          {oauthStatus === true ? (
            <span className="hub-wizard-tested">
              {getString("hub-wizard-oauth-logged-in")}
            </span>
          ) : (
            <Button
              variant="outline"
              size="sm"
              disabled={busy !== null || presetsFailed}
              onClick={handleLogin}
            >
              {getString("hub-wizard-oauth-login")}
            </Button>
          )}
          <span className="hub-wizard-hint">
            {getString("hub-wizard-oauth-hint")}
          </span>
        </div>
      ) : (
        <>
          <label className="hub-wizard-field">
            <span className="hub-wizard-label">
              {getString("hub-wizard-key")}
            </span>
            <Input
              type="password"
              value={apiKey}
              placeholder={getString("hub-wizard-key-placeholder")}
              className="hub-settings-form-input"
              onChange={(e) => {
                setApiKey(e.target.value);
                setTested(false);
              }}
            />
          </label>

          <div className="hub-wizard-actions">
            <Button
              variant="outline"
              size="sm"
              disabled={busy !== null || presetsFailed}
              onClick={handleTest}
            >
              {busy === "test"
                ? getString("hub-wizard-testing")
                : getString("hub-wizard-test")}
            </Button>
            {supportsOAuthKey && (
              <Button
                variant="ghost"
                size="sm"
                disabled={busy !== null || presetsFailed}
                onClick={handleOAuthKeyLogin}
              >
                {getString("hub-wizard-openrouter-signin")}
              </Button>
            )}
            {tested && (
              <span className="hub-wizard-tested">
                {getString("hub-wizard-test-ok")}
              </span>
            )}
          </div>
        </>
      )}

      <label className="hub-wizard-field">
        <span className="hub-wizard-label">
          {getString("hub-wizard-model")}
        </span>
        {selected?.recommendedModels?.length ? (
          <Select
            ariaLabel={getString("hub-wizard-model")}
            value={modelId}
            onChange={setModelId}
            placeholder={getString("hub-wizard-model-select")}
            options={[
              { value: "", label: getString("hub-wizard-model-select") },
              ...selected.recommendedModels.map((m) => ({
                value: m,
                label: m,
              })),
            ]}
          />
        ) : (
          <Input
            value={modelId}
            placeholder={getString("hub-wizard-model-placeholder")}
            onChange={(e) => setModelId(e.target.value)}
          />
        )}
      </label>

      <div className="hub-wizard-actions">
        <Button
          size="sm"
          disabled={busy !== null || presetsFailed}
          onClick={handleFinish}
        >
          {busy === "finish"
            ? getString("hub-wizard-finishing")
            : getString("hub-wizard-finish")}
        </Button>
        <span className="hub-wizard-hint">{getString("hub-wizard-hint")}</span>
      </div>
    </div>
  );
}
