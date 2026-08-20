/**
 * HubPrefWriter — Hub Settings 的 host 侧写入 + 副作用触发层。
 *
 * 目的：在 Hub 里改 pref 后，复刻原本由 Zotero 原生偏好面板生命周期触发的副作用，
 * 避免出现"Hub 改了但主进程内存/缓存/路由判定仍是旧状态"的退化。
 *
 * 覆盖的副作用（与 prefsEventHandler.ts + prefEvents.ts + prefApiKeys.ts 对齐）：
 *  1. setPrefDynamic 写入 pref（pref 系统是进程内单例，跨窗口立即可见）
 *  2. academic / tdm 任一字段变更 → PDFCache.clear()
 *  3. 任一 apiKey / provider apiKey 变更 → 触发 ProviderHealthChecker + AIProviderHealthChecker（debounce 500ms）
 *  4. provider/model 写入走 ConfigManager API（双写内存+pref + invalidateRegistryCache）
 *  5. 跨窗口广播 'leadero:prefChanged' 通知（best-effort）
 *
 * 注：原本 prefsEventHandler.ts 在面板关闭时统一跑 health check；这里改为
 * debounce 500ms 每次写入后即触发，体验更及时。
 *
 * @module bridge/hubPrefWriter
 */
import { setPrefDynamic, getPrefDynamic } from "../utils/prefs";
import ConfigManager from "../utils/config/ConfigManager";
import { broadcastPrefChanged } from "./broadcastPrefChanged";
import { getShortcutManager } from "./shortcutBridge";

/** Provider/model 写入结果。 */
export interface PrefWriteResult {
  success: boolean;
  error?: string;
}

// ==================== Health check debounce ====================

let healthCheckTimer: ReturnType<typeof setTimeout> | null = null;
const HEALTH_CHECK_DEBOUNCE_MS = 500;
let healthCheckRunning = false;
// L-18: 运行中收到的新触发不再被丢弃，而是记为 pending，当前检查结束后补跑一次。
let healthCheckRerunPending = false;

/**
 * 执行一次 health check。运行中收到新触发时置 rerunPending，finally 里补跑
 * （L-18：原实现 `if (healthCheckRunning) return;` 直接丢弃新触发）。
 */
async function runHealthCheck(): Promise<void> {
  if (healthCheckRunning) {
    healthCheckRerunPending = true;
    return;
  }
  healthCheckRunning = true;
  try {
    // 动态 import 避免循环依赖（ProviderHealthChecker 可能间接引用此模块的下游）
    const [{ default: providerHealthChecker }, { default: aiHealthChecker }] =
      await Promise.all([
        import("../core/search/ProviderHealthChecker"),
        import("../core/ai/AIProviderHealthChecker"),
      ]);
    await Promise.all([
      providerHealthChecker.runAllTests().catch(() => {
        // Zotero integration: health check is best-effort
      }),
      aiHealthChecker.runCheck().catch(() => {
        // Zotero integration: health check is best-effort
      }),
    ]);
  } catch {
    // Zotero integration: best-effort: health check 失败不阻塞写入
  } finally {
    healthCheckRunning = false;
    if (healthCheckRerunPending) {
      healthCheckRerunPending = false;
      void runHealthCheck();
    }
  }
}

/**
 * 调度一次 debounce 后的 health check。连续写入只会触发一次执行。
 * 内部加 running 锁防止并发执行（runAllTests/runCheck 本身也有锁，但这里加一层
 * 让日志更清晰）。
 */
export function scheduleHealthCheck(): void {
  if (healthCheckTimer) clearTimeout(healthCheckTimer);
  healthCheckTimer = setTimeout(() => {
    healthCheckTimer = null;
    void runHealthCheck();
  }, HEALTH_CHECK_DEBOUNCE_MS);
}

/** 取消挂起的 health check（仅在测试或销毁场景调用）。 */
export function cancelPendingHealthCheck(): void {
  if (healthCheckTimer) {
    clearTimeout(healthCheckTimer);
    healthCheckTimer = null;
  }
}

// ==================== API key 写入 ====================

/**
 * 写一个外部 API key（web-search / academic / tdm / patent 分组）。
 *
 * @param payload.key  dynamic pref key（如 "apis.semanticScholar.apiKey"）
 * @param payload.value 新值
 * @param payload.clearsPdfCache  是否清 PDF 缓存（academic / tdm 为 true）
 */
export async function setApiKey(payload: {
  group: string;
  key: string;
  value: string;
  clearsPdfCache?: boolean;
}): Promise<PrefWriteResult> {
  try {
    setPrefDynamic(payload.key, payload.value);

    if (payload.clearsPdfCache) {
      // 复刻 prefApiKeys.ts 的 clearPdfCache 行为（best-effort：pref 已写入，清理失败不阻塞）
      import("../core/metadata/PDFCache")
        .then((m) => (m as any).default?.clear?.())
        .catch(() => {});
    }

    // 外部 API key（非 provider 的 apiKey）影响 search provider 健康状态
    scheduleHealthCheck();
    broadcastPrefChanged(payload.key);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

/**
 * 写一个 AI provider 的 apiKey。走 ConfigManager.updateProvider 路径
 * （不能裸 setPrefDynamic，否则 ConfigManager 内存缓存不会刷新且无路回滚）。
 *
 * 等价于 LeaderoAPI.config.setApiKeyForProvider，但额外触发 health check + 广播。
 */
export async function setProviderApiKey(payload: {
  providerId: string;
  apiKey: string;
}): Promise<PrefWriteResult> {
  try {
    const provider = ConfigManager.getProvider(payload.providerId);
    if (!provider) return { success: false, error: "Provider not found" };
    provider.apiKey = payload.apiKey;
    ConfigManager.updateProvider(provider); // 内存 + pref 双写 + invalidateRegistryCache
    scheduleHealthCheck();
    broadcastPrefChanged(`provider:${payload.providerId}:apiKey`);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

// ==================== 通用 pref 写入（全局参数等） ====================

/**
 * M-09: cron.enabled 的运行时开关。servicesInit 只在启动时读一次该 pref，
 * 运行时在 Hub 里打开/关闭不会生效——在写入点挂钩：开 → initialize + start，
 * 关 → stop。异步 fire-and-forget，不阻塞写入返回。
 */
function applyCronRuntimeToggle(key: string, value: any): void {
  if (key !== "cron.enabled") return;
  void (async () => {
    try {
      const { default: cronScheduler } = await import("../core/cron/CronScheduler");
      if (value === true) {
        await cronScheduler.initialize();
        cronScheduler.start();
      } else {
        cronScheduler.stop();
      }
    } catch (e) {
      Zotero.debug("[Leadero] cron runtime enable failed: " + e);
    }
  })();
}

/**
 * 写一个通用 pref（如 vision.enabled / ai.toolConcurrency / ai.maxIterations）。
 * 用于全局参数这类不涉及 ConfigManager 缓存的简单 pref。
 */
export function setGlobalParam(key: string, value: any): PrefWriteResult {
  try {
    setPrefDynamic(key, value);
    applyCronRuntimeToggle(key, value); // M-09
    broadcastPrefChanged(key);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

/**
 * 批量写入多个通用 pref，提供 best-effort 原子性（任一失败则逆序回滚已写入的旧值）。
 *
 * 用于多步必须同时生效的语义（如 SecuritySection 开启 bypass：whitelist + modeKind +
 * bypassMode 三步，任一失败留下半成品状态是安全敏感的——bypassMode=true 但 mode 未设
 * 可能导致"绕过所有审批"）。
 *
 * 实现策略：
 *  1. 记录每个 key 的旧值（回滚用）
 *  2. 顺序写入；任一失败立即停止
 *  3. 失败时逆序回写旧值（已写入成功的部分恢复原状）
 *  4. 无论成功/失败都广播所有涉及 key（让跨窗口订阅方同步到最终状态）
 *
 * 注：setPrefDynamic 是进程内同步操作，回滚是可靠的；broadcastPrefChanged 是 best-effort。
 * 这不是数据库级事务（跨多个独立 pref key 无法在同一事务内），但在单进程同步写入语义下
 * 已能保证"调用返回后，pref 系统要么全部生效、要么全部回滚"。
 */
export function setGlobalParams(
  entries: { key: string; value: any }[],
): PrefWriteResult {
  const written: { key: string; oldValue: any }[] = [];
  try {
    for (const { key, value } of entries) {
      written.push({ key, oldValue: getPrefDynamic(key) });
      setPrefDynamic(key, value);
    }
    // 全部写入成功，统一广播；变更集里含 cron.enabled 时挂钩运行时开关（M-09）
    for (const { key, value } of entries) {
      applyCronRuntimeToggle(key, value);
      broadcastPrefChanged(key);
    }
    return { success: true };
  } catch (e: any) {
    // 逆序回滚已写入的 key（后写入的先恢复，顺序无关紧要但逆序更直觉）
    for (let i = written.length - 1; i >= 0; i--) {
      const { key, oldValue } = written[i];
      try {
        setPrefDynamic(key, oldValue);
        broadcastPrefChanged(key);
      } catch {
        // Zotero integration: 回滚失败 best-effort
      }
    }
    return { success: false, error: e?.message || String(e) };
  }
}

// ==================== Model 参数写入 ====================

/** Model 参数字段白名单（防止任意 field 写入）。 */
const MODEL_FIELDS = new Set([
  "temperature",
  "contextWindow",
  "maxOutputTokens",
  "thinkingEnabled",
  "thinkingModel",
  "capabilities",
  "name",
  "supportsVision",
]);

/**
 * 写一个 model 参数。强制走 ConfigManager.updateModel（双写 + invalidateRegistryCache）。
 *
 * @param payload.modelId  model id（ConfigManager 中的 m.id）
 * @param payload.field    字段名（temperature / contextWindow / ... / capabilities）
 * @param payload.value    新值
 */
export function setModelParam(payload: {
  modelId: string;
  field: string;
  value: any;
}): PrefWriteResult {
  try {
    if (!MODEL_FIELDS.has(payload.field)) {
      return { success: false, error: `Field not allowed: ${payload.field}` };
    }
    const model = ConfigManager.getAllModels().find(
      (m) => m.id === payload.modelId,
    );
    if (!model) return { success: false, error: "Model not found" };
    (model as any)[payload.field] = payload.value;
    ConfigManager.updateModel(model);
    broadcastPrefChanged(`model:${payload.modelId}:${payload.field}`);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

// ==================== Feature → model 映射写入 ====================

/**
 * 设置某 feature 的默认 model。
 *
 * embedding 特殊：原生 prefProviderFeatureConfig.ts 在切换 embedding model 时会
 * 清 PdfChunkStore 旧 chunks 触发重新索引。Phase 1 暂不做完整 PdfChunkStore 联动
 * （依赖 transformers.js，留 Phase 2），只写 pref。
 *
 * @param payload.feature  feature 名（translation / chat / agent / vision / embedding）
 * @param payload.modelId  ConfigManager 中的 model id
 */
export async function setFeatureModel(payload: {
  feature: string;
  modelId: string;
}): Promise<PrefWriteResult> {
  try {
    // embedding 特殊路径（对齐原生 prefProviderFeatureConfig.ts:139-141 行为）：
    // embedding 特殊路径：按 modelId 前缀自动路由 local / api 模式。
    // - "Xenova/" 开头 → 本地 ONNX 模式（写 embedding.local.model + mode=local）
    // - 其他 → API 模式（写 ai.selection.embedding + mode=api，与 LLM/Agent 统一架构）
    if (payload.feature === "embedding") {
      const isLocal = payload.modelId.startsWith("Xenova/");
      const prevMode = String(getPrefDynamic("embedding.mode") || "");
      const prevLocal = String(getPrefDynamic("embedding.local.model") || "");
      const prevApi = String(ConfigManager.getModelForFeature("embedding") || "");
      const prevModel = prevMode === "local" ? prevLocal : prevApi;

      if (isLocal) {
        setPrefDynamic("embedding.local.model", payload.modelId);
        setPrefDynamic("embedding.mode", "local");
        ConfigManager.setModelForFeature("embedding", "");
      } else {
        setPrefDynamic("embedding.mode", "api");
        ConfigManager.setModelForFeature("embedding", payload.modelId);
      }
      broadcastPrefChanged("embedding.local.model");
      broadcastPrefChanged("embedding.mode");
      broadcastPrefChanged("ai.selection.embedding");
      // 触发 PdfChunkStore 重新索引（异步、best-effort）——模型/维度变了旧索引失效；
      // 清理失败不阻塞 pref 写入， stale chunks 会在下次搜索时被覆盖
      if (prevModel && prevModel !== payload.modelId) {
        import("../core/search/PdfChunkStore")
          .then((m) => (m as any).default?.deleteChunksByModel?.(prevModel))
          .catch(() => {});
      }
      return { success: true };
    }
    ConfigManager.setModelForFeature(payload.feature as any, payload.modelId);
    broadcastPrefChanged(`feature:${payload.feature}`);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

// ==================== Embedding ====================

/**
 * 列出已下载的本地 embedding 模型。
 *
 * 优先查询 ModelDownloadManager 的真实下载状态；若不可用则回退到
 * preferences.xthml menulist 中硬编码的 3 个 Xenova 候选，保证 UI 可渲染。
 */
export async function listDownloadedEmbeddingModels(): Promise<string[]> {
  try {
    const mod: any = await import("../core/embedding/ModelDownloadManager");
    const mgr = mod?.default;
    if (mgr && typeof mgr.listDownloadedModels === "function") {
      const list = await mgr.listDownloadedModels();
      if (Array.isArray(list) && list.length > 0) return list;
    }
  } catch {
    // Zotero integration:
    /* fall through to defaults */
  }
  // Fallback: must match ModelDownloadManager.AVAILABLE_MODELS names.
  // B4 fix: removed bogus "paraphrase-multilingual-MiniLM-L12-v2" (not in
  // AVAILABLE_MODELS — the real entry is mpnet-base-v2); added e5-small.
  return [
    "Xenova/multilingual-e5-small",
    "Xenova/all-MiniLM-L6-v2",
    "Xenova/paraphrase-multilingual-mpnet-base-v2",
    "Xenova/multilingual-e5-large",
  ];
}

// ==================== Java Runtime (for OpenDataLoader) ====================

export interface JavaRuntimeStatus {
  ready: boolean;
  version?: string;
  path?: string;
  managed?: boolean;
  error?: string;
}

/**
 * Query whether a usable Java runtime is available. Prefers the plugin-managed
 * JRE (downloaded via installJavaRuntime), falls back to system detection.
 * Exposed to React via the `settings.javaRuntime.status` action.
 */
export async function getJavaRuntimeStatus(): Promise<JavaRuntimeStatus> {
  try {
    const { getJavaStatus } = await import("../core/pdf/JavaRuntimeManager");
    return await getJavaStatus();
  } catch (e: any) {
    return { ready: false, error: e?.message || String(e) };
  }
}

export interface JavaRuntimeInstallResult {
  success: boolean;
  path?: string;
  error?: string;
}

/**
 * Download + extract a portable Temurin JRE into the user's data directory.
 * Real-time progress is pushed via sendNotifyToIframe('javaRuntime.installProgress')
 * so the React layer can show download/extract percentages. Resolves once
 * the JRE is ready (or on error).
 */
export async function installJavaRuntime(): Promise<JavaRuntimeInstallResult> {
  try {
    const { downloadJRE } = await import("../core/pdf/JavaRuntimeManager");
    const path = await downloadJRE(17, (p) => {
      try {
        // Best-effort: push progress to Hub iframe via window bridge
        const wm = (Components.classes as any)[
          "@mozilla.org/appshell/window-mediator;1"
        ]?.getService((Components.interfaces as any).nsIWindowMediator);
        if (!wm) return;
        const enumerator = wm.getEnumerator("leadero:hub");
        while (enumerator.hasMoreElements()) {
          const win = enumerator.getNext() as any;
          const bridge = win?.__hubBridge;
          if (bridge && typeof bridge.sendNotifyToIframe === "function") {
            bridge.sendNotifyToIframe("javaRuntime.installProgress", p);
          }
        }
      } catch {
        // Zotero integration: best-effort
      }
    });
    return { success: true, path };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

// ==================== B2: 需 reload 的 section 副作用 ====================

/**
 * 写 autoAnalyze.* / autoScan.* / pdfParser.opendataloader.autoWatch 等 AutoAnalyzer 消费的 pref。
 * AutoAnalyzer 启动时把 pref 缓存进 this.config，必须显式 reloadFromPrefs 才能生效。
 * 参考 src/modules/prefs/prefEvents.ts:68-75 的原生行为。
 * 注意：pdfParser.opendataloader.autoWatch 属于 OpenDataLoader PDF（旧 pref key 保留用于兼容）。
 */
export function setAutoAnalyzerParam(key: string, value: any): PrefWriteResult {
  try {
    setPrefDynamic(key, value);
    import("../core/AutoAnalyzer")
      .then((m) => (m as any).default?.reloadFromPrefs?.())
      .catch(() => {
        // AutoAnalyzer reload 是 best-effort 副作用：pref 已写入，下次自动运行会读取新值
      });
    broadcastPrefChanged(key);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

/**
 * 写 autoActions.* 等 AutoActions 消费的 pref。
 * AutoActions 启动时缓存进 config，必须显式 reloadFromPrefs。
 */
export function setAutoActionsParam(key: string, value: any): PrefWriteResult {
  try {
    setPrefDynamic(key, value);
    import("../core/AutoActions")
      .then((m) => (m as any).default?.reloadFromPrefs?.())
      .catch(() => {
        // AutoActions reload 是 best-effort 副作用：pref 已写入，下次触发会读取新值
      });
    broadcastPrefChanged(key);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

/**
 * 写 brain.* pref。BrainTriggers / BrainContextBuilder 等消费方实时读 pref（A 类），
 * 不需要 reload store。但仍需要 broadcastPrefChanged 让跨窗口 React 同步。
 */
export function setBrainParam(key: string, value: any): PrefWriteResult {
  try {
    setPrefDynamic(key, value);
    broadcastPrefChanged(key);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

/**
 * 改 prompts.customDir 后必须 promptTemplateManager.reload()，否则 manager 仍用
 * 旧目录的模板。参考 src/modules/prefs/prefEvents.ts:111-133 的原生行为。
 */
export async function setPromptDir(path: string): Promise<PrefWriteResult> {
  try {
    setPrefDynamic("prompts.customDir", path);
    const mod: any = await import("../core/prompt/PromptTemplateManager");
    await mod?.default?.reload?.();
    broadcastPrefChanged("prompts.customDir");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

/**
 * 写 tools.disabled JSON 数组。ToolManager 的 gating（isToolEnabled）实时读 pref（A 类），
 * 不需要 reload。但仍需要 broadcastPrefChanged 让跨窗口 React 同步。
 *
 * 注：ToolManager.reload() 是为了重扫 builtin tool 定义（plugin 重装场景），
 * 不在 setToolsDisabled 路径触发。Refresh 按钮单独调 tools.reload bridge。
 */
export function setToolsDisabled(disabledIds: string[]): PrefWriteResult {
  try {
    setPrefDynamic("tools.disabled", JSON.stringify(disabledIds));
    broadcastPrefChanged("tools.disabled");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

// ==================== B3: Shortcuts（必须走 ShortcutManager API）====================

/**
 * 改快捷键。
 *
 * ⚠ 关键：必须调 shortcutManager.updateKey(id, newKey)，**不能裸 setPrefDynamic**。
 * 原因：键盘 handler 读的是 ShortcutManager 单例内存里的 shortcut.currentKey，
 * 不是 pref。直接写 pref 不会让 handler 用新 key 触发。
 *
 * updateKey 内部同时更新内存 Map 和 pref（双写）。
 */
export async function updateShortcut(
  id: string,
  newKey: string,
): Promise<PrefWriteResult> {
  try {
    const mgr = getShortcutManager();
    if (!mgr || typeof mgr.updateKey !== "function") {
      return { success: false, error: "ShortcutManager unavailable" };
    }
    const ok = mgr.updateKey(id, newKey);
    if (!ok) return { success: false, error: `Cannot update shortcut: ${id}` };
    broadcastPrefChanged(`shortcut:${id}`);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

/**
 * 重置单个快捷键到默认。同样走 ShortcutManager.resetToDefault，保证内存 + pref 同步。
 */
export async function resetShortcut(id: string): Promise<PrefWriteResult> {
  try {
    const mgr = getShortcutManager();
    if (!mgr || typeof mgr.resetToDefault !== "function") {
      return { success: false, error: "ShortcutManager unavailable" };
    }
    const ok = mgr.resetToDefault(id);
    if (!ok) return { success: false, error: `Shortcut not found: ${id}` };
    broadcastPrefChanged(`shortcut:${id}`);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

/**
 * 重置全部快捷键到默认。
 */
export async function resetAllShortcuts(): Promise<PrefWriteResult> {
  try {
    const mgr = getShortcutManager();
    if (!mgr || typeof mgr.resetAllToDefaults !== "function") {
      return { success: false, error: "ShortcutManager unavailable" };
    }
    mgr.resetAllToDefaults();
    broadcastPrefChanged("shortcut:all");
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}
