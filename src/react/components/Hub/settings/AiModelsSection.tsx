/**
 * AiModelsSection — Hub 设置页的 AI Models 分类（重新设计版）。
 *
 * 改进（vs 旧版）：
 *  - 顶部用 sticky header 显示分类标题
 *  - Global Parameters 用独立卡片，vision.enabled 用 Toggle（vs 裸 checkbox）
 *  - Provider 用堆叠卡片（每张卡片含 Provider 信息 + apiKey 编辑 + 该 provider 的 models 列表）
 *  - Model 列表行：点击整行进入详情页（vs 旧版的行内 5 input 挤一行）
 *  - Model 详情页：完整参数表单（temperature/contextWindow/maxOutput/thinking/capabilities），
 *    顶部"返回"按钮，全程在同一右侧内容区切换（非弹窗/抽屉）
 *  - 全局搜索态：自动展开所有 Provider 卡片，过滤掉不匹配的 model
 *  - 反馈：删除用 useConfirm 替代 confirm()；OAuth 用 Badge 替代纯文字；保存用 Badge "已保存"
 *
 * Phase 1 范围（不变）：全局参数 + provider/model 只读 + apiKey/参数编辑 +
 * feature→model 映射 + 删除；不含 OAuth 登录/连接测试/新建。
 *
 * @module react/components/Hub/settings/AiModelsSection
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getString } from "../../../utils/locale";
import { hubRequest } from "../../../utils/hubBridge";
import { toErrorMessage } from "../../../utils/error";
import { usePref } from "../../../hooks/usePref";
import { prefsGetDynamic, prefsSetDynamic } from "../../../utils/prefsHelpers";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { Badge } from "@/components/ui/Badge";
import { Toggle } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { NumberField } from "./PrefFields";
import { NumberField as BaseNumberField } from "@/components/ui/number-field";
import { useSettingsSearch, matchesQuery } from "./SettingsSearch";
import {
  ArrowLeftIconSvg,
  TrashIconSvg,
  ChevronDownIconSvg,
  ChevronUpIconSvg,
  StarIconSvgIfPresent,
  CheckIconSvg,
  PencilIconSvg,
  LogInIconSvg,
  LogOutIconSvg,
} from "./icons";
import { ApiKeyInput } from "./ApiKeyInput";
import { Select } from "@/components/ui/select";
import Button from "@/components/ui/button";

interface ProviderRow {
  id: string;
  name: string;
  adapter: string;
  baseUrl: string;
  apiKey: string;
  isPreset: boolean;
  authMode?: string;
  recommendedModels?: string[];
}

interface ModelRow {
  id: string;
  name: string;
  modelId: string;
  providerId: string;
  temperature: number;
  contextWindow: number;
  thinkingEnabled: boolean;
  thinkingModel: string;
  maxOutputTokens?: number;
  supportsVision?: boolean;
  capabilities?: string[];
}

const FEATURES = [
  "translation",
  "chat",
  "agent",
  "vision",
  "embedding",
] as const;
type Feature = (typeof FEATURES)[number];
const OAUTH_PROVIDER_IDS = new Set(["copilot", "codex"]);

const FEATURE_LABEL_KEY: Record<Feature, string> = {
  translation: "pref-ai-feature-translation-label",
  chat: "pref-ai-feature-chat-label",
  agent: "pref-ai-feature-agent-label",
  vision: "pref-ai-feature-vision-label",
  embedding: "pref-ai-feature-embedding-label",
};

/**
 * ModelDetailPage — Model 详情页（独立子组件）。
 *
 * 设计要点（修 Bug-2 / Bug-3 / Bug-6）：
 *  - 受控 input（value 而非 defaultValue）+ 本地 draft state
 *  - commit 失败时回滚 draft（之前 commit 失败后 input 显示新值不回滚）
 *  - 补齐字段：name / thinkingModel / supportsVision（之前缺编辑入口）
 *  - 删除按钮文案改为专用 hub-settings-delete（之前误用 hub-settings-key-clear）
 *
 * 每次 model 切换通过 key={model.id} 强制重挂载，draft 重新从 model 初始化。
 */
interface ModelDetailPageProps {
  model: ModelRow;
  providerName?: string;
  onBack: () => void;
  onDelete: () => void;
  onCommitField: (model: ModelRow, field: string, value: any) => Promise<void>;
  highlight: (text: string) => React.ReactNode;
}

function ModelDetailPage({
  model,
  providerName,
  onBack,
  onDelete,
  onCommitField,
  highlight,
}: ModelDetailPageProps): React.ReactElement {
  // 受控 draft：从 model 初始化，commit 失败回滚
  const [draft, setDraft] = useState<ModelRow>(model);
  // 已保存反馈：{ field: 'saved' } 1.2s 后清
  const [savedField, setSavedField] = useState<string | null>(null);

  useEffect(() => {
    if (savedField === null) return;
    const t = setTimeout(() => setSavedField(null), 1200);
    return () => clearTimeout(t);
  }, [savedField]);

  const commitField = async (field: string, value: any) => {
    const prevValue = (draft as any)[field];
    if (prevValue === value) return;
    // 乐观更新
    setDraft((d) => ({ ...d, [field]: value }));
    try {
      await onCommitField(model, field, value);
      setSavedField(field);
    } catch (e) {
      // 回滚到原值
      setDraft((d) => ({ ...d, [field]: prevValue }));
      throw e;
    }
  };

  const toggleCap = async (feat: string, checked: boolean) => {
    const prevCaps = draft.capabilities ?? [];
    const nextCaps = checked
      ? Array.from(new Set([...prevCaps, feat]))
      : prevCaps.filter((c) => c !== feat);
    // 复用 commitField 走 capabilities 一致路径（含回滚）
    await commitField("capabilities", nextCaps);
  };

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-model-detail">
        <Button
          variant="ghost"
          size="sm"
          className="hub-settings-back"
          onClick={onBack}
        >
          <ArrowLeftIconSvg size={14} />
          {getString("hub-settings-model-detail-back")}
        </Button>
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">{highlight(draft.name)}</h2>
          <Button
            variant="ghost"
            size="sm"
            className="hub-settings-delete-btn"
            onClick={onDelete}
          >
            <TrashIconSvg size={14} />
            {getString("hub-settings-delete")}
          </Button>
        </header>
        <p className="hub-settings-view-desc">
          {draft.modelId}
          {providerName && ` · ${providerName}`}
        </p>

        <div className="hub-settings-form">
          <label className="hub-settings-form-field">
            <span className="hub-settings-form-label">
              {getString("pref-model-display-name-label")}
            </span>
            <Input
              className="hub-settings-form-input"
              type="text"
              value={draft.name}
              spellCheck={false}
              onChange={(e) =>
                setDraft((d) => ({ ...d, name: e.target.value }))
              }
              onBlur={(e) => commitField("name", e.target.value)}
            />
            {savedField === "name" && <SaveMark />}
          </label>
          <label className="hub-settings-form-field">
            <span className="hub-settings-form-label">
              {getString("pref-model-temperature-label")}
            </span>
            <BaseNumberField
              className="hub-settings-form-input"
              min={0}
              max={2}
              step={0.1}
              value={draft.temperature}
              onChange={(v) => setDraft((d) => ({ ...d, temperature: v ?? 0 }))}
              onBlur={() => commitField("temperature", draft.temperature)}
            />
            {savedField === "temperature" && <SaveMark />}
          </label>
          <label className="hub-settings-form-field">
            <span className="hub-settings-form-label">
              {getString("pref-model-contextwindow-label")}
            </span>
            <BaseNumberField
              className="hub-settings-form-input"
              min={1024}
              max={2000000}
              step={1024}
              value={draft.contextWindow}
              onChange={(v) =>
                setDraft((d) => ({
                  ...d,
                  contextWindow: v ?? 0,
                }))
              }
              onBlur={() => commitField("contextWindow", draft.contextWindow)}
            />
            {savedField === "contextWindow" && <SaveMark />}
          </label>
          <label className="hub-settings-form-field">
            <span className="hub-settings-form-label">
              {getString("pref-model-maxoutput-label")}
            </span>
            <BaseNumberField
              className="hub-settings-form-input"
              min={1}
              max={1000000}
              step={1}
              value={draft.maxOutputTokens ?? null}
              placeholder="auto"
              onChange={(v) => {
                setDraft((d) => ({
                  ...d,
                  maxOutputTokens: v,
                }));
              }}
              onBlur={() =>
                commitField("maxOutputTokens", draft.maxOutputTokens)
              }
            />
            {savedField === "maxOutputTokens" && <SaveMark />}
          </label>
          <label className="hub-settings-form-field">
            <span className="hub-settings-form-label">
              {getString("pref-model-thinking-model-label")}
            </span>
            <Input
              className="hub-settings-form-input"
              type="text"
              value={draft.thinkingModel}
              placeholder="e.g. thinking"
              onChange={(e) =>
                setDraft((d) => ({ ...d, thinkingModel: e.target.value }))
              }
              onBlur={(e) => commitField("thinkingModel", e.target.value)}
            />
            {savedField === "thinkingModel" && <SaveMark />}
          </label>
          <label className="hub-settings-form-field hub-settings-form-toggle">
            <Toggle
              checked={!!draft.thinkingEnabled}
              onChange={(v) => commitField("thinkingEnabled", v)}
              ariaLabel={getString("pref-model-thinking-enabled")}
            />
            <span>{getString("pref-model-thinking-enabled")}</span>
          </label>
          <label className="hub-settings-form-field hub-settings-form-toggle">
            <Toggle
              checked={!!draft.supportsVision}
              onChange={(v) => commitField("supportsVision", v)}
              ariaLabel={getString("pref-model-supports-vision-label")}
            />
            <span>{getString("pref-model-supports-vision-label")}</span>
          </label>
        </div>

        <div className="hub-settings-caps">
          <div className="hub-settings-caps-title">
            {getString("hub-settings-section-features")}
          </div>
          <div className="hub-settings-caps-grid">
            {(["translation", "chat", "agent", "vision"] as const).map(
              (feat) => (
                <label key={feat} className="hub-settings-cap">
                  <Toggle
                    checked={(draft.capabilities ?? []).includes(feat)}
                    onChange={(v) => toggleCap(feat, v)}
                    ariaLabel={getString(FEATURE_LABEL_KEY[feat])}
                  />
                  <span>{getString(FEATURE_LABEL_KEY[feat])}</span>
                </label>
              ),
            )}
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}

/** 行内 "已保存" 反馈（绿色 ✓ Saved）。 */
function SaveMark(): React.ReactElement {
  return (
    <span className="hub-api-key-saved" role="status">
      <CheckIconSvg size={12} />
      {getString("hub-settings-saved")}
    </span>
  );
}

/**
 * ProviderDetailPage — Provider 详情/编辑页（Phase 2）。
 *
 * 编辑字段：name / baseUrl / apiKey（OAuth 只读）。
 * 删除走父组件传入的 onDelete。
 */
interface ProviderDetailPageProps {
  provider: ProviderRow;
  onBack: () => void;
  onDelete: () => void;
  onCommitField: (
    provider: ProviderRow,
    field: string,
    value: any,
  ) => Promise<void>;
  highlight: (text: string) => React.ReactNode;
}

function ProviderDetailPage({
  provider,
  onBack,
  onDelete,
  onCommitField,
  highlight,
}: ProviderDetailPageProps): React.ReactElement {
  const isOAuth =
    OAUTH_PROVIDER_IDS.has(provider.id) || provider.authMode === "oauth";
  const [draft, setDraft] = useState<ProviderRow>(provider);
  const [savedField, setSavedField] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const [oauthStatus, setOAuthStatus] = useState<boolean | null>(null);
  const toast = useToast();
  const confirm = useConfirm();

  useEffect(() => {
    if (savedField === null) return;
    const t = setTimeout(() => setSavedField(null), 1200);
    return () => clearTimeout(t);
  }, [savedField]);

  const commitField = async (field: string, value: any) => {
    const prevValue = (draft as any)[field];
    if (prevValue === value) return;
    setDraft((d) => ({ ...d, [field]: value }));
    try {
      await onCommitField(provider, field, value);
      setSavedField(field);
    } catch (e) {
      setDraft((d) => ({ ...d, [field]: prevValue }));
      throw e;
    }
  };

  // ---- OAuth status / login / logout ----
  useEffect(() => {
    if (!isOAuth) return;
    let cancelled = false;
    (async () => {
      try {
        const status = await hubRequest<{ loggedIn: boolean }>("auth.getOAuthStatus", {
          providerId: provider.id,
        });
        if (!cancelled) setOAuthStatus(!!status?.loggedIn);
      } catch {
        if (!cancelled) setOAuthStatus(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOAuth, provider.id]);

  const handleLogin = useCallback(async () => {
    setLoggingIn(true);
    try {
      await hubRequest("auth.loginOAuth", { providerId: provider.id });
      toast.success(getString("hub-settings-saved"));
      setOAuthStatus(true);
    } catch (e) {
      toast.error(toErrorMessage(e, "Login failed"));
    } finally {
      setLoggingIn(false);
    }
  }, [provider.id, toast]);

  const handleLogout = useCallback(async () => {
    const ok = await confirm({
      title: getString("hub-settings-section-providers"),
      message: getString("hub-settings-delete-confirm", { name: provider.name }),
      danger: true,
    });
    if (!ok) return;
    try {
      await hubRequest("auth.logoutOAuth", { providerId: provider.id });
      toast.success(getString("hub-settings-removed"));
      setOAuthStatus(false);
    } catch (e) {
      toast.error(toErrorMessage(e, "Logout failed"));
    }
  }, [confirm, provider.id, provider.name, toast]);

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-provider-detail">
        <Button
          variant="ghost"
          size="sm"
          className="hub-settings-back"
          onClick={onBack}
        >
          <ArrowLeftIconSvg size={14} />
          {getString("hub-settings-model-detail-back")}
        </Button>
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">{highlight(draft.name)}</h2>
          <Button
            variant="ghost"
            size="sm"
            className="hub-settings-delete-btn"
            onClick={onDelete}
          >
            <TrashIconSvg size={14} />
            {getString("hub-settings-delete")}
          </Button>
        </header>
        <p className="hub-settings-view-desc">{draft.adapter}</p>

        <div className="hub-settings-form">
          <label className="hub-settings-form-field">
            <span className="hub-settings-form-label">
              {getString("pref-model-display-name-label")}
            </span>
            <Input
              className="hub-settings-form-input"
              type="text"
              value={draft.name}
              spellCheck={false}
              onChange={(e) =>
                setDraft((d) => ({ ...d, name: e.target.value }))
              }
              onBlur={(e) => commitField("name", e.target.value)}
            />
            {savedField === "name" && <SaveMark />}
          </label>
          <label className="hub-settings-form-field">
            <span className="hub-settings-form-label">
              {getString("hub-settings-provider-base-url")}
            </span>
            <Input
              className="hub-settings-form-input"
              type="text"
              value={draft.baseUrl}
              spellCheck={false}
              onChange={(e) =>
                setDraft((d) => ({ ...d, baseUrl: e.target.value }))
              }
              onBlur={(e) => commitField("baseUrl", e.target.value)}
            />
            {savedField === "baseUrl" && <SaveMark />}
          </label>
          <label className="hub-settings-form-field">
            <span className="hub-settings-form-label">
              {getString("hub-settings-provider-api-key")}
            </span>
            <Input
              className="hub-settings-form-input"
              type="text"
              value={draft.apiKey}
              spellCheck={false}
              disabled={isOAuth}
              onChange={(e) =>
                setDraft((d) => ({ ...d, apiKey: e.target.value }))
              }
              onBlur={(e) => commitField("apiKey", e.target.value)}
            />
            {isOAuth && (
              <div className="hub-settings-form-field hub-settings-oauth-row">
                {oauthStatus === true ? (
                  <>
                    <span className="hub-settings-hint">
                      {getString("hub-settings-oauth-connected")}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      className="hub-settings-oauth-btn"
                      onClick={handleLogout}
                    >
                      <LogOutIconSvg size={14} />
                      {getString("hub-settings-oauth-logout")}
                    </Button>
                  </>
                ) : oauthStatus === false ? (
                  <>
                    <span className="hub-settings-hint">
                      {getString("hub-settings-oauth-disconnected")}
                    </span>
                    <Button
                      variant="default"
                      size="sm"
                      className="hub-settings-oauth-btn"
                      onClick={handleLogin}
                      disabled={loggingIn}
                    >
                      {loggingIn ? (
                        <Spinner size={14} />
                      ) : (
                        <LogInIconSvg size={14} />
                      )}
                      {getString("hub-settings-oauth-login")}
                    </Button>
                  </>
                ) : (
                  <span className="hub-settings-hint">
                    {getString("hub-settings-oauth-disconnected")}
                  </span>
                )}
              </div>
            )}
            {savedField === "apiKey" && <SaveMark />}
          </label>
        </div>
      </section>
    </ErrorBoundary>
  );
}

export function AiModelsSection(): React.ReactElement {
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [models, setModels] = useState<ModelRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [embeddingModels, setEmbeddingModels] = useState<string[]>([]);
  const [featureModels, setFeatureModels] = useState<Record<Feature, string>>({
    translation: "",
    chat: "",
    agent: "",
    vision: "",
    embedding: "",
  });
  // 详情页：当前选中的 model id（null = 列表态）
  const [detailModelId, setDetailModelId] = useState<string | null>(null);
  // Provider 详情/编辑页（Phase 2）
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null);
  // provider 卡片折叠态（持久化到 ui.collapsedProviders，与 ApiKeysSection 的
  // ui.collapsedApiGroups 行为一致）
  const [collapsedProviders, setCollapsedProviders] = useState<
    Record<string, boolean>
  >({});

  const [visionEnabled] = usePref<boolean>("vision.enabled", false);

  const { isSearching, query, highlight } = useSettingsSearch();
  const confirm = useConfirm();
  const toast = useToast();

  // 全局参数写入走 hubPrefWriter（触发跨窗口广播 + 未来可能的副作用），
  // 不能直接用 usePref 的 setter（只写 pref 不广播，违反 usePref.ts 头注释约定）。
  const setGlobalParam = useCallback(
    async (key: string, value: any) => {
      try {
        await hubRequest("settings.setGlobalParam", { key, value });
      } catch (e) {
        toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
      }
    },
    [toast],
  );

  const refresh = useCallback(async () => {
    try {
      // embedding 特殊：从 embedding.local.model 读（原生 prefProviderFeatureConfig
      // 切换 embedding 时显式清空 ai.selection.embedding，所以不能从后者读当前值）。
      const [
        p,
        m,
        downloadedEmb,
        fChat,
        fAgent,
        fVision,
        fTrans,
        embLocalModel,
      ] = await Promise.all([
        hubRequest<ProviderRow[]>("config.getAllProvidersFull"),
        hubRequest<ModelRow[]>("config.getAllModelsFull"),
        hubRequest<string[]>("settings.embedding.listDownloaded"),
        hubRequest<string>("config.getModelForFeature", { feature: "chat" }),
        hubRequest<string>("config.getModelForFeature", { feature: "agent" }),
        hubRequest<string>("config.getModelForFeature", { feature: "vision" }),
        hubRequest<string>("config.getModelForFeature", {
          feature: "translation",
        }),
        prefsGetDynamic("embedding.local.model"),
      ]);
      setProviders(p ?? []);
      setModels(m ?? []);
      setEmbeddingModels(downloadedEmb ?? []);
      setFeatureModels({
        translation: fTrans ?? "",
        chat: fChat ?? "",
        agent: fAgent ?? "",
        vision: fVision ?? "",
        embedding: String(embLocalModel ?? ""),
      });
      setLoading(false);
    } catch (e) {
      setLoadError(toErrorMessage(e, String(e)));
      setLoading(false);
    }
  }, []);

  // 挂载时拉折叠持久化状态（与 ApiKeysSection 的 ui.collapsedApiGroups 一致）
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const raw = await prefsGetDynamic("ui.collapsedProviders");
      if (cancelled) return;
      let map: Record<string, boolean> = {};
      if (typeof raw === "string" && raw) {
        try {
          map = JSON.parse(raw);
        } catch {
          /* ignore */
        }
      }
      setCollapsedProviders(map);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  /** Provider 折叠/展开：本地更新 + 持久化到 ui.collapsedProviders。 */
  const toggleProviderCollapsed = useCallback((providerId: string) => {
    setCollapsedProviders((prev) => {
      const next = { ...prev, [providerId]: !prev[providerId] };
      prefsSetDynamic("ui.collapsedProviders", JSON.stringify(next)).catch(
        () => {},
      );
      return next;
    });
  }, []);

  // ---- Provider apiKey 编辑 ----
  const commitProviderApiKey = useCallback(
    async (provider: ProviderRow, apiKey: string) => {
      if (provider.apiKey === apiKey) return;
      try {
        await hubRequest("settings.setProviderApiKey", {
          providerId: provider.id,
          apiKey,
        });
        setProviders((prev) =>
          prev.map((p) => (p.id === provider.id ? { ...p, apiKey } : p)),
        );
      } catch (e) {
        toast.error(toErrorMessage(e, "Save failed"));
        throw e;
      }
    },
    [toast],
  );

  // Provider 删除（Phase 2 预留：provider 卡片尚未绑定删除按钮）。
  // 逻辑完整，待 UI 接入后即可启用，暂以 eslint-disable 避免 lint 阻断。
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const deleteProvider = useCallback(
    async (provider: ProviderRow) => {
      const ok = await confirm({
        title: getString("hub-settings-section-providers"),
        message: getString("hub-settings-delete-confirm", {
          name: provider.name,
        }),
        danger: true,
      });
      if (!ok) return;
      try {
        await hubRequest("config.removeProvider", { providerId: provider.id });
        toast.success(getString("hub-settings-removed"));
        await refresh();
      } catch (e) {
        toast.error(toErrorMessage(e, "Delete failed"));
      }
    },
    [confirm, toast, refresh],
  );

  // Provider 字段编辑（详情页用）
  const commitProviderField = useCallback(
    async (provider: ProviderRow, field: string, value: any) => {
      try {
        await hubRequest("config.updateProvider", {
          id: provider.id,
          name: field === "name" ? value : provider.name,
          adapter: provider.adapter,
          baseUrl: field === "baseUrl" ? value : provider.baseUrl,
          apiKey: field === "apiKey" ? value : provider.apiKey,
          isPreset: provider.isPreset,
          authMode: provider.authMode,
          recommendedModels: provider.recommendedModels,
        });
        setProviders((prev) =>
          prev.map((p) => (p.id === provider.id ? { ...p, [field]: value } : p)),
        );
      } catch (e) {
        toast.error(toErrorMessage(e, "Save failed"));
        throw e;
      }
    },
    [toast],
  );

  // ---- Model 参数编辑（详情页用） ----
  const commitModelField = useCallback(
    async (model: ModelRow, field: string, value: any) => {
      try {
        await hubRequest("settings.setModelParam", {
          modelId: model.id,
          field,
          value,
        });
        setModels((prev) =>
          prev.map((m) => (m.id === model.id ? { ...m, [field]: value } : m)),
        );
      } catch (e) {
        toast.error(toErrorMessage(e, "Save failed"));
        throw e;
      }
    },
    [toast],
  );

  const deleteModel = useCallback(
    async (model: ModelRow) => {
      const ok = await confirm({
        title: getString("hub-settings-section-models"),
        message: getString("hub-settings-delete-confirm", { name: model.name }),
        danger: true,
      });
      if (!ok) return;
      try {
        await hubRequest("config.removeModel", { modelId: model.id });
        toast.success(getString("hub-settings-removed"));
        setDetailModelId(null);
        await refresh();
      } catch (e) {
        toast.error(toErrorMessage(e, "Delete failed"));
      }
    },
    [confirm, toast, refresh],
  );

  const setFeatureModel = useCallback(
    async (feature: Feature, modelId: string) => {
      try {
        await hubRequest("settings.setFeatureModel", { feature, modelId });
        setFeatureModels((prev) => ({ ...prev, [feature]: modelId }));
      } catch (e) {
        toast.error(toErrorMessage(e, "Save failed"));
      }
    },
    [toast],
  );

  const detailModel = useMemo(
    () => models.find((m) => m.id === detailModelId) ?? null,
    [models, detailModelId],
  );

  if (loading) {
    return (
      <EmptyState
        busy
        icon={<Spinner size={24} />}
        title={getString("common-loading")}
      />
    );
  }
  if (loadError) {
    return <EmptyState title={loadError} />;
  }

  // ============ Model 详情页 ============
  if (detailModel) {
    return (
      <ModelDetailPage
        key={detailModel.id}
        model={detailModel}
        providerName={
          providers.find((p) => p.id === detailModel.providerId)?.name
        }
        onBack={() => setDetailModelId(null)}
        onDelete={() => deleteModel(detailModel)}
        onCommitField={commitModelField}
        highlight={highlight}
      />
    );
  }

  // ============ Provider 详情/编辑页（Phase 2） ============
  const editingProvider = providers.find((p) => p.id === editingProviderId) ?? null;
  if (editingProvider) {
    return (
      <ProviderDetailPage
        key={editingProvider.id}
        provider={editingProvider}
        onBack={() => setEditingProviderId(null)}
        onDelete={async () => {
          await deleteProvider(editingProvider);
          setEditingProviderId(null);
        }}
        onCommitField={commitProviderField}
        highlight={highlight}
      />
    );
  }

  // ============ 列表态（Provider 卡片堆叠 + 全局参数 + feature 映射） ============
  const visibleProviders = providers.filter(
    (p) =>
      !isSearching ||
      matchesQuery(p.name, query) ||
      models.some(
        (m) =>
          m.providerId === p.id &&
          (matchesQuery(m.name, query) || matchesQuery(m.modelId, query)),
      ),
  );

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-ai-models">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("hub-settings-section-ai-models")}
          </h2>
        </header>

        {/* ---- Global Parameters ---- */}
        <div className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-section-global")}
          </div>
          <div className="hub-settings-card-body">
            <label className="hub-settings-form-row">
              <span className="hub-settings-form-label">
                {getString("pref-vision-enabled-label")}
              </span>
              <Toggle
                checked={visionEnabled}
                onChange={(v) => setGlobalParam("vision.enabled", v)}
                ariaLabel={getString("pref-vision-enabled-label")}
              />
            </label>
            <NumberField
              prefKey="ai.toolConcurrency"
              labelKey="pref-tool-concurrency-label"
              defaultValue={3}
              min={1}
              max={10}
              step={1}
            />
            <NumberField
              prefKey="ai.maxIterations"
              labelKey="pref-max-iterations-label"
              defaultValue={100}
              min={1}
              max={200}
              step={1}
            />
          </div>
        </div>

        {/* ---- Providers (卡片堆叠) ---- */}
        <div className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-section-providers")}
          </div>
          {providers.length === 0 && (
            <div className="hub-settings-empty-line">
              {getString("hub-settings-no-providers")}
            </div>
          )}
          <div className="hub-settings-card-body">
            {visibleProviders.map((p) => {
              const isOAuth =
                OAUTH_PROVIDER_IDS.has(p.id) || p.authMode === "oauth";
              const providerModels = models.filter(
                (m) => m.providerId === p.id,
              );
              const isCollapsed = isSearching
                ? false
                : !!collapsedProviders[p.id];
              const visibleModels = isSearching
                ? providerModels.filter(
                    (m) =>
                      matchesQuery(m.name, query) ||
                      matchesQuery(m.modelId, query),
                  )
                : providerModels;
              return (
                <div
                  className={`hub-provider-card${isCollapsed ? " is-collapsed" : ""}`}
                  key={p.id}
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    className="hub-provider-card-head"
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleProviderCollapsed(p.id)}
                  >
                    <span className="hub-provider-card-chevron">
                      {isCollapsed ? (
                        <ChevronDownIconSvg size={14} />
                      ) : (
                        <ChevronUpIconSvg size={14} />
                      )}
                    </span>
                    <span className="hub-provider-card-name">
                      {highlight(p.name)}
                    </span>
                    <span className="hub-provider-card-adapter">
                      {p.adapter}
                    </span>
                    {isOAuth && (
                      <Badge tone={p.apiKey ? "success" : "neutral"}>
                        {p.apiKey
                          ? getString("hub-settings-oauth-connected")
                          : getString("hub-settings-oauth-disconnected")}
                      </Badge>
                    )}
                    <Badge tone="neutral">
                      {getString("hub-settings-provider-models-count", {
                        count: providerModels.length,
                      })}
                    </Badge>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="hub-provider-card-edit"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingProviderId(p.id);
                      }}
                      tooltip={getString("common-edit")}
                    >
                      <PencilIconSvg size={14} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="hub-provider-card-delete"
                      onClick={(e) => {
                        e.stopPropagation();
                        void deleteProvider(p);
                      }}
                      tooltip={getString("hub-settings-delete")}
                    >
                      <TrashIconSvg size={14} />
                    </Button>
                  </Button>

                  {!isCollapsed && (
                    <div className="hub-provider-card-body">
                      {/* apiKey 输入（复用 ApiKeyInput：含 mask/show-hide/复制/ASCII 校验）。
                          OAuth provider 只读 + 提示去 Zotero 偏好。*/}
                      <div className="hub-provider-apikey-row">
                        <ApiKeyInput
                          labelText={getString("hub-settings-provider-api-key")}
                          value={p.apiKey ?? ""}
                          badAscii={!!p.apiKey && /[^\x20-\x7E]/.test(p.apiKey)}
                          isSearching={isSearching}
                          readOnly={isOAuth}
                          placeholderText={
                            isOAuth
                              ? getString("hub-settings-copilot-oauth-hint")
                              : undefined
                          }
                          onCommit={(v) => commitProviderApiKey(p, v)}
                        />
                      </div>

                      {/* Models 列表（行可点击进详情） */}
                      {visibleModels.length === 0 ? (
                        isSearching && (
                          <div className="hub-settings-empty-line">
                            {getString("hub-settings-search-no-results", {
                              query,
                            })}
                          </div>
                        )
                      ) : (
                        <div className="hub-model-list">
                          {visibleModels.map((m) => {
                            const isChatDefault = featureModels.chat === m.id;
                            return (
                              <Button
                                variant="ghost"
                                size="sm"
                                key={m.id}
                                className="hub-model-list-row"
                                onClick={() => setDetailModelId(m.id)}
                              >
                                <span className="hub-model-list-name">
                                  {highlight(m.name)}
                                  {isChatDefault && (
                                    <span
                                      className="hub-model-list-star"
                                      title={getString(
                                        "hub-settings-feature-default-model",
                                        { feature: "chat" },
                                      )}
                                    >
                                      <StarIconSvgIfPresent size={12} />
                                    </span>
                                  )}
                                </span>
                                <span className="hub-model-list-meta">
                                  {m.modelId}
                                </span>
                                <span className="hub-model-list-caps">
                                  {(m.capabilities ?? [])
                                    .slice(0, 3)
                                    .map((c) => (
                                      <Badge key={c} tone="neutral">
                                        {c}
                                      </Badge>
                                    ))}
                                </span>
                              </Button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* ---- Feature → Model ---- */}
        <div className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-section-features")}
          </div>
          <div className="hub-settings-card-body">
            {FEATURES.map((feature) => {
              // embedding 用裸模型名作 value（host 端 ai.selection.embedding 实际存裸名，
              // 且原生 prefProviderFeatureConfig.ts:141 切换 embedding 时显式清空此 pref）。
              // 这里读取用 embedding.local.model，commit 时写 embedding.local.model +
              // 清空 ai.selection.embedding（与原生行为一致）。
              const embeddingCurrentValue =
                featureModels.embedding &&
                featureModels.embedding.startsWith("local:")
                  ? featureModels.embedding.slice("local:".length)
                  : featureModels.embedding;
              const currentValue =
                feature === "embedding"
                  ? embeddingCurrentValue
                  : featureModels[feature];
              const options =
                feature === "embedding"
                  ? embeddingModels.map((mn) => ({ value: mn, label: mn }))
                  : models
                      .filter((m) => (m.capabilities ?? []).includes(feature))
                      .map((m) => ({
                        value: m.id,
                        label: `${m.name} (${m.modelId})`,
                      }));
              return (
                <label className="hub-settings-form-row" key={feature}>
                  <span className="hub-settings-form-label">
                    {getString(FEATURE_LABEL_KEY[feature])}
                  </span>
                  <Select
                    className="hub-settings-form-select"
                    value={currentValue}
                    onChange={(v) => setFeatureModel(feature, v)}
                    options={[{ value: "", label: "—" }, ...options]}
                  />
                </label>
              );
            })}
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
