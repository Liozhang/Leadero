/**
 * AiModelsSection — Hub 设置页的 AI Models 分类（重新设计版)。
 *
 * 改进（vs 旧版)：
 *  - 顶部用 sticky header 显示分类标题
 *  - Global Parameters 用独立卡片，vision.enabled 用 Toggle（vs 裸 checkbox)
 *  - Provider 用堆叠卡片（每张卡片含 Provider 信息 + apiKey 编辑 + 该 provider 的 models 列表)
 *  - Model 列表行：点击整行进入详情页（vs 旧版的行内 5 input 挤一行)
 *  - Model 详情页：完整参数表单（temperature/contextWindow/maxOutput/thinking/capabilities)，
 *    顶部"返回"按钮，全程在同一右侧内容区切换（非弹窗/抽屉)
 *  - 反馈：删除用 useConfirm 替代 confirm()；OAuth 用 Badge 替代纯文字；保存用 Badge "已保存"
 *
 * Phase 1 范围（不变)：全局参数 + provider/model 只读 + apiKey/参数编辑 +
 * feature→model 映射 + 删除；不含 OAuth 登录/连接测试/新建。
 *
 * @module react/components/Hub/settings/AiModelsSection
 */
import { Card } from "@/components/ui/card";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { getString } from "../../../utils/locale";
import { hubRequest } from "../../../utils/hubBridge";
import { toErrorMessage } from "../../../utils/error";
import { usePref } from "../../../hooks/usePref";
import { useCollapseState } from "../../../hooks/useCollapseState";
import { getBridge } from "../../../utils/bridge";
import { prefsGetDynamic } from "../../../utils/prefsHelpers";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "./SectionHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { Badge } from "@/components/ui/Badge";
import { Toggle } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { NumberField } from "./PrefFields";
import { QuickStartWizard } from "./QuickStartWizard";
import { NumberField as BaseNumberField } from "@/components/ui/number-field";
import {
  ArrowLeftIconSvg,
  TrashIconSvg,
  ChevronDownIconSvg,
  ChevronUpIconSvg,
  StarIconSvgIfPresent,
  CheckIconSvg,
  PlusIconSvg,
  LogInIconSvg,
  LogOutIconSvg,
} from "./icons";
import { ApiKeyInput } from "./ApiKeyInput";
import { SectionLoading } from "./SectionLoading";
import { Select } from "@/components/ui/select";
import Button from "@/components/ui/button";
import { ICON } from "../../../utils/iconSizes";
import { ModelDialog } from "./ModelDialog";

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
  providerId: string;
  name: string;
  modelId: string;
  adapter: string;
  baseUrl: string;
  apiKey: string;
  temperature: number;
  contextWindow: number;
  maxOutputTokens?: number;
  thinkingEnabled: boolean;
  thinkingModel: string;
  supportsVision: boolean;
  capabilities: string[];
}

/** Lean capability rows from config.getModelsByCapabilityFlagged RPC. */
interface CapabilityRows {
  rows: { id: string; name: string; modelId: string }[];
  /** false = fallback (all models, none verified-capable). */
  verified: boolean;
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

/** 本地 ONNX 嵌入模型清单（与 ModelDownloadManager.AVAILABLE_MODELS 对齐)。 */
const LOCAL_EMBEDDING_MODELS = [
  "Xenova/multilingual-e5-small",
  "Xenova/all-MiniLM-L6-v2",
  "Xenova/paraphrase-multilingual-mpnet-base-v2",
  "Xenova/multilingual-e5-large",
];

const FEATURE_LABEL_KEY: Record<Feature, string> = {
  translation: "pref-ai-feature-translation-label",
  chat: "pref-ai-feature-chat-label",
  agent: "pref-ai-feature-agent-label",
  vision: "pref-ai-feature-vision-label",
  embedding: "pref-ai-feature-embedding-label",
};

/**
 * 能力徽章展示名映射（修 UX-L1 部分)：已知能力枚举走 FTL，
 * 未知/自定义枚举原样显示（避免缺 key 时渲染裸 key)。
 */
const CAPABILITY_LABEL_KEY: Record<string, string> = { ...FEATURE_LABEL_KEY };

/** 能力枚举 → 本地化显示名。 */
function capabilityLabel(c: string): string {
  const key = CAPABILITY_LABEL_KEY[c];
  return key ? getString(key) : c;
}

export function AiModelsSection(): React.ReactElement {
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [models, setModels] = useState<ModelRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [embeddingModels, setEmbeddingModels] = useState<string[]>([]);
  // Per-feature capability rows from the flagged RPC (non-embedding features).
  // When absent (not yet resolved / RPC failed) the dropdown falls back to the
  // local capabilities filter so it never empties.
  const [capRowsByFeature, setCapRowsByFeature] = useState<
    Partial<Record<Feature, CapabilityRows>>
  >({});
  const [featureModels, setFeatureModels] = useState<Record<Feature, string>>({
    translation: "",
    chat: "",
    agent: "",
    vision: "",
    embedding: "",
  });
  // 弹窗：当前编辑的 model（null = 无弹窗)
  const [editingModel, setEditingModel] = useState<ModelRow | null>(null);
  // 是否正在"添加 model"弹窗
  const [isAddingModel, setIsAddingModel] = useState(false);
  // provider 卡片折叠态 — localStorage（视图状态，已迁出 ui.collapsedProviders pref)
  const [collapsedProviders, toggleProviderCollapsed] =
    useCollapseState("providers");

  // ---- Local embedding download/delete（迁移自原生 prefEmbedding.ts)----
  const [embeddingBusy, setEmbeddingBusy] = useState<
    "download" | "delete" | null
  >(null);
  const [embeddingProgress, setEmbeddingProgress] = useState("");
  /** 当前下拉选中的本地模型名（Xenova/ 前缀 = 本地)。 */
  const embeddingTarget = featureModels.embedding?.startsWith("Xenova/")
    ? featureModels.embedding
    : null;

  // 下载进度：宿主 trackPagesUsed…（settings.embedding.progress notify) → 百分比文本
  useEffect(() => {
    const bridge = getBridge();
    if (!bridge?.on) return;
    return bridge.on("settings.embedding.progress", (p: any) => {
      const pr = p?.progress;
      if (!pr) return;
      if (pr.totalBytes > 0 && pr.percent > 0) {
        setEmbeddingProgress(`${pr.file ?? ""} ${pr.percent}%`);
      } else if (pr.downloadedBytes > 0) {
        setEmbeddingProgress(
          `${pr.file ?? ""} ${(pr.downloadedBytes / 1_000_000).toFixed(1)}MB`,
        );
      } else {
        setEmbeddingProgress(`${pr.file ?? ""} …`);
      }
    });
  }, []);

  const [visionEnabled] = usePref<boolean>("vision.enabled", false);
  const confirm = useConfirm();
  const toast = useToast();

  // 全局参数写入走 hubPrefWriter（触发跨窗口广播 + 未来可能的副作用)，
  // 不能直接用 usePref 的 setter（只写 pref 不广播，违反 usePref.ts 头注释约定)。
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
      // 切换 embedding 时显式清空 ai.selection.embedding，所以不能从后者读当前值)。
      const [
        p,
        m,
        downloadedEmb,
        fChat,
        fAgent,
        fVision,
        fTrans,
        embLocalModel,
        embMode,
        fEmbedding,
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
        prefsGetDynamic("embedding.mode"),
        hubRequest<string>("config.getModelForFeature", {
          feature: "embedding",
        }),
      ]);
      setProviders(p ?? []);
      setModels(m ?? []);
      setEmbeddingModels(downloadedEmb ?? []);
      // embedding current value: API mode reads feature config, local reads pref
      const embCurrent =
        embMode === "local"
          ? String(embLocalModel ?? "")
          : String(fEmbedding ?? "");
      setFeatureModels({
        translation: fTrans ?? "",
        chat: fChat ?? "",
        agent: fAgent ?? "",
        vision: fVision ?? "",
        embedding: embCurrent,
      });
      setLoading(false);
    } catch (e) {
      setLoadError(toErrorMessage(e, String(e)));
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Fetch capability-flagged rows for non-embedding features whenever the model
  // list changes (mount / after add/delete/edit). On per-feature RPC failure the
  // entry is left absent so the dropdown renders the local-filter fallback.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const feats: Feature[] = ["translation", "chat", "agent", "vision"];
      type RpcShape = {
        models: { id: string; name: string; modelId: string }[];
        verified: boolean;
      } | null;
      const results = await Promise.all(
        feats.map((f) =>
          hubRequest<RpcShape>("config.getModelsByCapabilityFlagged", {
            feature: f,
          })
            .then((res) => [f, res] as const)
            .catch(() => [f, null] as const),
        ),
      );
      if (cancelled) return;
      setCapRowsByFeature((prev) => {
        const next: Partial<Record<Feature, CapabilityRows>> = { ...prev };
        for (const [f, res] of results) {
          if (res && Array.isArray(res.models)) {
            next[f as Feature] = {
              rows: res.models.map((r) => ({
                id: String(r?.id ?? ""),
                name: String(r?.name ?? ""),
                modelId: String(r?.modelId ?? ""),
              })),
              verified: !!res.verified,
            };
          }
        }
        return next;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [models]);

  const handleEmbeddingDownload = useCallback(async () => {
    if (!embeddingTarget) return;
    setEmbeddingBusy("download");
    setEmbeddingProgress("");
    try {
      const res = await hubRequest<{ success: boolean; error?: string }>(
        "settings.embedding.download",
        { model: embeddingTarget },
      );
      if (res?.success) {
        toast.success(getString("pref-embedding-local-success"));
        await refresh();
      } else {
        toast.error(res?.error || getString("pref-embedding-local-failed"));
      }
    } catch (e) {
      toast.error(toErrorMessage(e, getString("pref-embedding-local-failed")));
    } finally {
      setEmbeddingBusy(null);
      setEmbeddingProgress("");
    }
  }, [embeddingTarget, refresh, toast]);

  const handleEmbeddingDelete = useCallback(async () => {
    if (!embeddingTarget) return;
    const ok = await confirm({
      title: getString("pref-model-tab-embedding"),
      message: getString("pref-embedding-local-delete-confirm"),
      danger: true,
      confirmLabel: getString("pref-embedding-local-delete"),
    });
    if (!ok) return;
    setEmbeddingBusy("delete");
    try {
      await hubRequest("settings.embedding.delete", { model: embeddingTarget });
      toast.success(getString("pref-embedding-local-delete-success"));
      await refresh();
    } catch (e) {
      toast.error(toErrorMessage(e, getString("pref-embedding-local-failed")));
    } finally {
      setEmbeddingBusy(null);
    }
  }, [confirm, embeddingTarget, refresh, toast]);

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

  // Provider 删除（Phase 2 预留：provider 卡片尚未绑定删除按钮)。
  // 逻辑完整，待 UI 接入后即可启用，暂以 eslint-disable 避免 lint 阻断。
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

  // Provider 字段编辑（详情页用)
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
          prev.map((p) =>
            p.id === provider.id ? { ...p, [field]: value } : p,
          ),
        );
      } catch (e) {
        toast.error(toErrorMessage(e, "Save failed"));
        throw e;
      }
    },
    [toast],
  );

  // ---- Model 参数编辑（详情页用)  ----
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

  const handleAddModel = useCallback(
    async (payload: {
      providerId: string;
      modelId: string;
      name: string;
      capabilities: string[];
    }) => {
      try {
        const added = await hubRequest<{ success: boolean; id: string }>(
          "config.addModel",
          payload,
        );
        if (added?.id) {
          toast.success(getString("hub-settings-saved"));
          await refresh();
          return { success: true, id: added.id };
        } else {
          toast.error(toErrorMessage(new Error("model-create-failed")));
          return { success: false, id: "", error: "model-create-failed" };
        }
      } catch (e) {
        toast.error(toErrorMessage(e, "Failed to add model"));
        return {
          success: false,
          id: "",
          error: toErrorMessage(e, "Failed to add model"),
        };
      }
    },
    [toast, refresh],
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
        setEditingModel(null);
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

  if (loading) {
    return <SectionLoading title={getString("common-loading")} />;
  }
  if (loadError) {
    return <EmptyState title={loadError} />;
  }

  // ============ 列表态（Provider 卡片堆叠 + 全局参数 + feature 映射) ============
  const visibleProviders = providers.filter((p) => {
    const hasModels = models.some((m) => m.providerId === p.id);
    return hasModels;
  });

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-ai-models">
        <SettingsSectionHeader
          title={getString("hub-settings-section-ai-models")}
        />

        {/* ---- Global Parameters ---- */}
        <Card className="hub-settings-card">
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
        </Card>

        {/* ---- Providers (卡片堆叠) ---- */}
        <Card className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-section-providers")}
            <Button
              variant="default"
              size="sm"
              disabled={providers.length === 0}
              onClick={() => {
                setEditingModel(null);
                setIsAddingModel(true);
              }}
            >
              <PlusIconSvg size={ICON.sm} />
              {getString("hub-settings-model-add-title")}
            </Button>
          </div>
          {providers.length === 0 && (
            /* 首次使用：向导取代空态文案 — 一屏完成 provider/key/model/
               chat+agent 指派（对标竞品"贴一个 key 即用"的基线)。 */
            <QuickStartWizard onDone={refresh} />
          )}
          <div className="hub-settings-card-body">
            {visibleProviders.length === 0 && (
              <div className="hub-settings-empty-line">
                {getString("hub-settings-no-providers")}
              </div>
            )}
            {visibleProviders.length > 0 &&
              visibleProviders.map((p) => {
              const isOAuth =
                p.authMode === "oauth" ||
                (OAUTH_PROVIDER_IDS.has(p.id) && p.authMode !== "api");
              const providerModels = models.filter(
                (m) => m.providerId === p.id,
              );
              const isCollapsed = !!collapsedProviders[p.id];
              const visibleModels = providerModels;
              return (
                <Card
                  className={`hub-provider-card${isCollapsed ? " is-collapsed" : ""}`}
                  key={p.id}
                >
                  <div className="hub-provider-card-head">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="hub-provider-card-collapse"
                      onClick={() => toggleProviderCollapsed(p.id)}
                      aria-expanded={!isCollapsed}
                    >
                      <span className="hub-provider-card-chevron">
                        {isCollapsed ? (
                          <ChevronDownIconSvg size={ICON.base} />
                        ) : (
                          <ChevronUpIconSvg size={ICON.base} />
                        )}
                      </span>
                      <span className="hub-provider-card-name">
                        {p.name}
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
                    </Button>
                    <div className="hub-provider-card-actions">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="hub-provider-card-delete"
                        onClick={(e) => {
                          e.stopPropagation();
                          void deleteProvider(p);
                        }}
                        onKeyDown={(e) => e.stopPropagation()}
                        tooltip={getString("hub-settings-delete")}
                        aria-label={getString("hub-settings-delete")}
                      >
                        <TrashIconSvg size={ICON.base} />
                      </Button>
                    </div>
                  </div>

                  {!isCollapsed && (
                    <div className="hub-provider-card-body">
                      {/* apiKey 输入（复用 ApiKeyInput：含 mask/show-hide/复制/ASCII 校验)。
                          OAuth provider 只读 + 提示去 Zotero 偏好。*/}
                      <div className="hub-provider-apikey-row">
                        <ApiKeyInput
                          labelText={getString("hub-settings-provider-api-key")}
                          value={p.apiKey ?? ""}
                          badAscii={!!p.apiKey && /[^\x20-\x7E]/.test(p.apiKey)}
                          isSearching={false}
                          readOnly={isOAuth}
                          placeholderText={
                            isOAuth
                              ? getString("hub-settings-copilot-oauth-hint")
                              : undefined
                          }
                          onCommit={(v) => commitProviderApiKey(p, v)}
                        />
                      </div>

                      {/* Models 列表（行可点击进详情) */}
                      {visibleModels.length === 0 ? (
                        <div className="hub-settings-empty-line">
                          {getString("hub-settings-no-models")}
                        </div>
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
                                aria-label={m.name}
                                onClick={() => setEditingModel(m)}
                              >
                                <span className="hub-model-list-name">
                                  {m.name}
                                  {isChatDefault && (
                                    <span
                                      className="hub-model-list-star"
                                      title={getString(
                                        "hub-settings-feature-default-model",
                                        { feature: "chat" },
                                      )}
                                    >
                                      <StarIconSvgIfPresent size={ICON.sm} />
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
                                        {capabilityLabel(c)}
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
                </Card>
              );
            })}
          </div>
        </Card>

        {/* ---- Feature → Model ---- */}
        <Card className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-section-features")}
          </div>
          <div className="hub-settings-card-body">
            {FEATURES.map((feature) => {
              // embedding: value is the model id (API model id or local "Xenova/..." name).
              // hubPrefWriter routes by "Xenova/" prefix → local vs api mode automatically.
              const currentValue =
                feature === "embedding"
                  ? featureModels.embedding
                  : featureModels[feature];
              let options: { value: string; label: string }[];
              if (feature === "embedding") {
                options = [
                  // API models from OpenAI-compatible providers (any can do /v1/embeddings)
                  ...models
                    .filter((m) => {
                      const prov = providers.find((p) => p.id === m.providerId);
                      return prov?.adapter === "openai";
                    })
                    .map((m) => ({ value: m.id, label: m.name })),
                  // Local ONNX models (offline fallback, marked)
                  ...embeddingModels.map((mn) => ({
                    value: mn,
                    label: `[${getString("hub-settings-model-local")}] ${mn}`,
                  })),
                ];
              } else {
                const cap = capRowsByFeature[feature];
                if (cap) {
                  const suffix = cap.verified
                    ? ""
                    : getString("hub-settings-model-unverified-suffix");
                  options = cap.rows.map((r) => ({
                    value: r.id,
                    label: `${r.name} (${r.modelId})${suffix}`,
                  }));
                } else {
                  // RPC not resolved / failed → local filter so dropdown never empties
                  options = models
                    .filter((m) => (m.capabilities ?? []).includes(feature))
                    .map((m) => ({
                      value: m.id,
                      label: `${m.name} (${m.modelId})`,
                    }));
                }
              }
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
        </Card>

        {/* ---- Local embedding models（下载/删除 — 迁移自原生面板) ---- */}
        <Card className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("pref-model-tab-embedding")}
          </div>
          <div className="hub-settings-card-body">
            <p className="hub-settings-form-desc">
              {getString("pref-embedding-local-desc")}
            </p>
            <div className="hub-settings-form-row">
              <span className="hub-settings-form-label">
                {getString("pref-embedding-local-model-label")}
              </span>
              <Select
                className="hub-settings-form-select"
                value={
                  featureModels.embedding?.startsWith("Xenova/")
                    ? featureModels.embedding
                    : ""
                }
                onChange={(v) => {
                  if (v) setFeatureModel("embedding", v);
                }}
                options={[
                  { value: "", label: "—" },
                  ...LOCAL_EMBEDDING_MODELS.map((mn) => ({
                    value: mn,
                    label: embeddingModels.includes(mn)
                      ? mn
                      : `${mn} (${getString("hub-settings-model-not-downloaded")})`,
                  })),
                ]}
              />
            </div>
            <div className="hub-settings-actions">
              <Button
                variant="outline"
                size="sm"
                disabled={embeddingBusy !== null || !embeddingTarget}
                onClick={handleEmbeddingDownload}
              >
                {embeddingBusy === "download"
                  ? embeddingProgress
                  : getString("pref-embedding-local-download")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={embeddingBusy !== null || !embeddingTarget}
                onClick={handleEmbeddingDelete}
              >
                {getString("pref-embedding-local-delete")}
              </Button>
            </div>
          </div>
        </Card>

        {/* ---- Model Dialog (add/edit) ---- */}
        {(editingModel !== null || isAddingModel) && (
          <ModelDialog
            mode={isAddingModel ? "add" : "edit"}
            model={editingModel}
            providers={providers}
            onClose={() => {
              setEditingModel(null);
              setIsAddingModel(false);
            }}
            onCommitField={commitModelField}
            onAddModel={handleAddModel}
            onDelete={
              editingModel
                ? async () => {
                    await deleteModel(editingModel);
                  }
                : undefined
            }
          />
        )}
      </section>
    </ErrorBoundary>
  );
}
