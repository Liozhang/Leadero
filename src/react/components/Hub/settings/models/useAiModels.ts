/**
 * useAiModels — AI Models 设置分区的数据与动作 hook。
 *
 * 承载：providers/models/feature 映射加载（refresh）、capability-flagged
 * 行拉取、本地嵌入模型下载/删除、apiKey/model 参数提交、删除动作。
 * 视图组装留在 AiModelsSection.tsx。
 * 从 AiModelsSection.tsx 拆出（2026-08-22 组件复杂度整理批），逻辑逐字保留。
 *
 * @module react/components/Hub/settings/models/useAiModels
 */

import { useCallback, useEffect, useState } from "react";
import { getString } from "../../../../utils/locale";
import { hubRequest } from "../../../../utils/hubBridge";
import { toErrorMessage } from "../../../../utils/error";
import { usePref } from "../../../../hooks/usePref";
import { getBridge } from "../../../../utils/bridge";
import { prefsGetDynamic } from "../../../../utils/prefsHelpers";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import type { ProviderRow, ModelRow, CapabilityRows, Feature } from "./aiModelsTypes";

export function useAiModels() {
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
        toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
        throw e;
      }
    },
    [toast],
  );

  // Provider 删除（Phase 2 预留：provider 卡片尚未绑定删除按钮)。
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
        toast.error(toErrorMessage(e, getString("hub-settings-delete-failed")));
      }
    },
    [confirm, toast, refresh],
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
        toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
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
        toast.error(toErrorMessage(e, getString("hub-settings-delete-failed")));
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
        toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
      }
    },
    [toast],
  );

  return {
    // 状态
    providers,
    models,
    loading,
    loadError,
    embeddingModels,
    capRowsByFeature,
    featureModels,
    editingModel,
    setEditingModel,
    isAddingModel,
    setIsAddingModel,
    embeddingBusy,
    embeddingProgress,
    embeddingTarget,
    visionEnabled,
    // 动作
    refresh,
    setGlobalParam,
    handleEmbeddingDownload,
    handleEmbeddingDelete,
    commitProviderApiKey,
    deleteProvider,
    commitModelField,
    handleAddModel,
    deleteModel,
    setFeatureModel,
  };
}
