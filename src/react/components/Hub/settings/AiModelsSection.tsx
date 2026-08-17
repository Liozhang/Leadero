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
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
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
import { SectionLoading } from "./SectionLoading";
import { Select } from "@/components/ui/select";
import Button from "@/components/ui/button";
import { ICON } from "../../../utils/iconSizes";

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

/** 本地 ONNX 嵌入模型清单（与 ModelDownloadManager.AVAILABLE_MODELS 对齐）。 */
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
 * 能力徽章展示名映射（修 UX-L1 部分）：已知能力枚举走 FTL，
 * 未知/自定义枚举原样显示（避免缺 key 时渲染裸 key）。
 */
const CAPABILITY_LABEL_KEY: Record<string, string> = { ...FEATURE_LABEL_KEY };

/** 能力枚举 → 本地化显示名。 */
function capabilityLabel(c: string): string {
  const key = CAPABILITY_LABEL_KEY[c];
  return key ? getString(key) : c;
}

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
  // 最近一次成功提交的快照：数值字段校验失败（NaN/越界）时回滚到这里，
  // 避免非法值静默写入（修 UX-M18）。
  const committedRef = useRef<ModelRow>(model);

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
      committedRef.current = { ...committedRef.current, [field]: value };
      setSavedField(field);
    } catch (e) {
      // 回滚到原值
      setDraft((d) => ({ ...d, [field]: prevValue }));
      throw e;
    }
  };

  // 数值字段提交：NaN / 越界时拒绝提交并回滚到最近提交值
  // （错误 toast 由父级 commitModelField 统一弹出，这里 catch 防未处理 rejection）。
  const commitTemperature = () => {
    const v = Number(draft.temperature);
    if (Number.isNaN(v) || v < 0 || v > 2) {
      setDraft((d) => ({
        ...d,
        temperature: committedRef.current.temperature,
      }));
      return;
    }
    commitField("temperature", v).catch(() => {});
  };

  const commitContextWindow = () => {
    const v = Number(draft.contextWindow);
    if (Number.isNaN(v) || !Number.isInteger(v) || v <= 0) {
      setDraft((d) => ({
        ...d,
        contextWindow: committedRef.current.contextWindow,
      }));
      return;
    }
    commitField("contextWindow", v).catch(() => {});
  };

  const commitMaxOutputTokens = () => {
    const v = draft.maxOutputTokens;
    // null = auto（清空），允许提交
    if (v != null && (Number.isNaN(v) || !Number.isInteger(v) || v <= 0)) {
      setDraft((d) => ({
        ...d,
        maxOutputTokens: committedRef.current.maxOutputTokens,
      }));
      return;
    }
    commitField("maxOutputTokens", v).catch(() => {});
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
          <ArrowLeftIconSvg size={ICON.base} />
          {getString("hub-settings-model-detail-back")}
        </Button>
        <SettingsSectionHeader
          title={highlight(draft.name)}
          desc={
            <>
              {draft.modelId}
              {providerName && ` · ${providerName}`}
            </>
          }
        >
          <Button
            variant="ghost"
            size="sm"
            className="hub-settings-delete-btn"
            onClick={onDelete}
          >
            <TrashIconSvg size={ICON.base} />
            {getString("hub-settings-delete")}
          </Button>
        </SettingsSectionHeader>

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
              onBlur={commitTemperature}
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
              onBlur={commitContextWindow}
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
              placeholder={getString("pref-model-maxoutput-placeholder")}
              onChange={(v) => {
                setDraft((d) => ({
                  ...d,
                  maxOutputTokens: v,
                }));
              }}
              onBlur={commitMaxOutputTokens}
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
              placeholder={getString("pref-model-thinking-model-placeholder")}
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
      <CheckIconSvg size={ICON.sm} />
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
  // 连接测试（修 UX-H8）：向导之外唯一的 provider 连接验证入口
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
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
        const status = await hubRequest<{ loggedIn: boolean }>(
          "auth.getOAuthStatus",
          {
            providerId: provider.id,
          },
        );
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
      // OAuth 登出确认用专用文案（之前误用删除文案，修 UX-M19）
      message: getString("hub-settings-oauth-logout-confirm", {
        name: provider.name,
      }),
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

  // ---- Test connection（修 UX-H8）----
  // 与 QuickStartWizard 完全相同的 provider.testConnection RPC：
  // 成功/失败就地回显（Badge），失败附错误详情；OAuth provider 由宿主返回
  // { skipped: true, reason: "oauth" }，真正的门槛是登录态（与向导同判）。
  const handleTestConnection = useCallback(async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await hubRequest<{
        success: boolean;
        skipped?: boolean;
        reason?: string;
        error?: string;
      }>("provider.testConnection", { providerId: provider.id });
      if (res?.skipped && res?.reason === "oauth") {
        setTestResult({
          ok: oauthStatus === true,
          message: getString("hub-wizard-oauth-hint"),
        });
      } else if (res?.success) {
        setTestResult({
          ok: true,
          message: getString("hub-wizard-test-ok"),
        });
      } else {
        setTestResult({
          ok: false,
          message: res?.error
            ? getString("ux3-model-test-fail-detail", { error: res.error })
            : getString("hub-wizard-test-fail"),
        });
      }
    } catch (e) {
      setTestResult({
        ok: false,
        message: toErrorMessage(e, getString("hub-wizard-test-fail")),
      });
    } finally {
      setTesting(false);
    }
  }, [provider.id, oauthStatus]);

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-provider-detail">
        <Button
          variant="ghost"
          size="sm"
          className="hub-settings-back"
          onClick={onBack}
        >
          <ArrowLeftIconSvg size={ICON.base} />
          {getString("hub-settings-model-detail-back")}
        </Button>
        <SettingsSectionHeader
          title={highlight(draft.name)}
          desc={draft.adapter}
        >
          <Button
            variant="ghost"
            size="sm"
            className="hub-settings-delete-btn"
            onClick={onDelete}
          >
            <TrashIconSvg size={ICON.base} />
            {getString("hub-settings-delete")}
          </Button>
        </SettingsSectionHeader>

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
          {/* 复用 ApiKeyInput：mask/显隐/复制 + 行内保存反馈（修 UX-M12，
              之前 type="text" 明文裸露）。保存路径仍走 commitField("apiKey") →
              config.updateProvider，与 Provider 卡片列表行为一致。 */}
          <div className="hub-settings-form-field">
            <ApiKeyInput
              labelText={getString("hub-settings-provider-api-key")}
              value={draft.apiKey ?? ""}
              badAscii={!!draft.apiKey && /[^\x20-\x7E]/.test(draft.apiKey)}
              isSearching={false}
              readOnly={isOAuth}
              placeholderText={
                isOAuth
                  ? getString("hub-settings-copilot-oauth-hint")
                  : undefined
              }
              onCommit={(v) => commitField("apiKey", v)}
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
                      <LogOutIconSvg size={ICON.base} />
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
                        <LogInIconSvg size={ICON.base} />
                      )}
                      {getString("hub-settings-oauth-login")}
                    </Button>
                  </>
                ) : (
                  // null = 状态未知/检测中：中性文案，不显示"未连接"（修 UX-M21）
                  <span className="hub-settings-hint">
                    {getString("hub-settings-oauth-checking")}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 连接测试（修 UX-H8）：成功/失败就地回显 */}
        <div className="hub-settings-actions">
          <Button
            variant="outline"
            size="sm"
            disabled={testing}
            onClick={handleTestConnection}
          >
            {testing ? <Spinner size={14} /> : null}
            {testing
              ? getString("hub-wizard-testing")
              : getString("hub-wizard-test")}
          </Button>
          {testResult && (
            <Badge
              tone={testResult.ok ? "success" : "danger"}
              title={testResult.message}
            >
              {testResult.ok
                ? getString("hub-wizard-test-ok")
                : testResult.message}
            </Badge>
          )}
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
  // 详情页：当前选中的 model id（null = 列表态）
  const [detailModelId, setDetailModelId] = useState<string | null>(null);
  // Provider 详情/编辑页（Phase 2）
  const [editingProviderId, setEditingProviderId] = useState<string | null>(
    null,
  );
  // provider 卡片折叠态 — localStorage（视图状态，已迁出 ui.collapsedProviders pref）
  const [collapsedProviders, toggleProviderCollapsed] =
    useCollapseState("providers");

  // ---- Local embedding download/delete（迁移自原生 prefEmbedding.ts）----
  const [embeddingBusy, setEmbeddingBusy] = useState<
    "download" | "delete" | null
  >(null);
  const [embeddingProgress, setEmbeddingProgress] = useState("");
  /** 当前下拉选中的本地模型名（Xenova/ 前缀 = 本地）。 */
  const embeddingTarget = featureModels.embedding?.startsWith("Xenova/")
    ? featureModels.embedding
    : null;

  // 下载进度：宿主 trackPagesUsed…（settings.embedding.progress notify）→ 百分比文本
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

  // Provider 删除（Phase 2 预留：provider 卡片尚未绑定删除按钮）。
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
    return <SectionLoading title={getString("common-loading")} />;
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
  const editingProvider =
    providers.find((p) => p.id === editingProviderId) ?? null;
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
  const visibleProviders = providers.filter((p) => {
    const hasModels = models.some((m) => m.providerId === p.id);
    if (!isSearching) return hasModels;
    return (
      matchesQuery(p.name, query) ||
      models.some(
        (m) =>
          m.providerId === p.id &&
          (matchesQuery(m.name, query) || matchesQuery(m.modelId, query)),
      )
    );
  });

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-ai-models">
        <SettingsSectionHeader
          title={getString("hub-settings-section-ai-models")}
        />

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
            /* 首次使用：向导取代空态文案 — 一屏完成 provider/key/model/
               chat+agent 指派（对标竞品"贴一个 key 即用"的基线）。 */
            <QuickStartWizard onDone={refresh} />
          )}
          <div className="hub-settings-card-body">
            {visibleProviders.length === 0 && (
              <div className="hub-settings-empty-line">
                {getString("hub-settings-search-no-results", { query })}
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
                  {/* 外层用 div role=button（HTML 不允许 button 嵌套 button，
                      修 UX-M13）；样式由 .hub-provider-card-head 类驱动，与
                      ApiKeyInput 的 mask 行同构。键盘：Enter/Space 触发折叠。 */}
                  <div
                    role="button"
                    tabIndex={0}
                    aria-expanded={!isCollapsed}
                    className="hub-provider-card-head"
                    onClick={() => toggleProviderCollapsed(p.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleProviderCollapsed(p.id);
                      }
                    }}
                  >
                    <span className="hub-provider-card-chevron">
                      {isCollapsed ? (
                        <ChevronDownIconSvg size={ICON.base} />
                      ) : (
                        <ChevronUpIconSvg size={ICON.base} />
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
                    {/* 内层按钮：click 已 stopPropagation；keydown 也要阻断，
                        否则 Enter/Space 会冒泡触发外层折叠 */}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="hub-provider-card-edit"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingProviderId(p.id);
                      }}
                      onKeyDown={(e) => e.stopPropagation()}
                      tooltip={getString("common-edit")}
                      aria-label={getString("common-edit")}
                    >
                      <PencilIconSvg size={ICON.base} />
                    </Button>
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
                                aria-label={m.name}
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
        </div>

        {/* ---- Local embedding models（下载/删除 — 迁移自原生面板） ---- */}
        <div className="hub-settings-card">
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
        </div>
      </section>
    </ErrorBoundary>
  );
}
