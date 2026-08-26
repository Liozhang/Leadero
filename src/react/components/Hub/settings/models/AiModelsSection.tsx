/**
 * AiModelsSection — Hub 设置页的 AI Models 分类（重新设计版)。
 *
 * 改进（vs 旧版)：
 *  - 顶部用分类标题行标注分区（无吸顶；v1.72 勘误：原文 sticky 系过期描述）
 *  - Global Parameters 用独立卡片
 *  - Provider 用堆叠卡片（每张卡片含 Provider 信息 + apiKey 编辑 + 该 provider 的 models 列表)
 *  - Model 列表行：点击整行进入详情页（vs 旧版的行内 5 input 挤一行)
 *  - Model 详情页：完整参数表单，顶部"返回"按钮，全程在同一右侧内容区切换（非弹窗/抽屉)
 *
 * 数据与动作在 useAiModels；类型/映射在 aiModelsTypes；本文件只做视图组装。
 *
 * OAuth 管理（2026-08-26）：会话型 provider（Copilot/Codex，及登录后的
 * Google）的 apiKey 输入只读，卡片内提供登录/登出/重新登录；取 key 型
 * （OpenRouter）保留手动粘贴路径，另提供 OAuth 登录取 key 与登出（清 key）。
 *
 * @module react/components/Hub/settings/models/AiModelsSection
 */
import { Card } from "@/components/ui/card";
import React, { useState } from "react";
import { Input } from "@/components/ui/input";
import { getString } from "../../../../utils/locale";
import { useCollapseState } from "../../../../hooks/useCollapseState";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "../shared/SectionHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Badge } from "@/components/ui/Badge";
import { Toggle } from "@/components/ui/switch";
import { NumberField } from "../shared/PrefFields";
import { QuickStartWizard } from "./QuickStartWizard";
import {
  TrashIconSvg,
  ChevronDownIconSvg,
  ChevronUpIconSvg,
  StarIconSvgIfPresent,
  PlusIconSvg,
} from "../shared/icons";
import { ApiKeyInput } from "./ApiKeyInput";
import { SectionLoading } from "../shared/SectionLoading";
import { Select } from "@/components/ui/select";
import Button from "@/components/ui/button";
import { ICON } from "../../../../utils/iconSizes";
import { ModelDialog } from "./ModelDialog";
import { useAiModels } from "./useAiModels";
import {
  FEATURES,
  OAUTH_KEY_ACQUISITION_IDS,
  LOCAL_EMBEDDING_MODELS,
  FEATURE_LABEL_KEY,
  capabilityLabel,
} from "./aiModelsTypes";

export function AiModelsSection(): React.ReactElement {
  const m = useAiModels();
  // provider 卡片折叠态 — localStorage（视图状态，已迁出 ui.collapsedProviders pref)
  const [collapsedProviders, toggleProviderCollapsed] =
    useCollapseState("providers");
  // Google client id 输入草稿（null = 未编辑，显示已存值；blur 才写 pref）
  const [googleIdDraft, setGoogleIdDraft] = useState<string | null>(null);

  if (m.loading) {
    return <SectionLoading title={getString("common-loading")} />;
  }
  if (m.loadError) {
    return <EmptyState title={m.loadError} />;
  }

  // ============ 列表态（Provider 卡片堆叠 + 全局参数 + feature 映射) ============
  const visibleProviders = m.providers.filter((p) => {
    const hasModels = m.models.some((mm) => mm.providerId === p.id);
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
              /* v1.52 S5：向导在场（providers 空）时降 outline——Finish 是唯一黑主钮 */
              variant={m.providers.length === 0 ? "outline" : "default"}
              size="sm"
              disabled={m.providers.length === 0}
              onClick={() => {
                m.setEditingModel(null);
                m.setIsAddingModel(true);
              }}
            >
              <PlusIconSvg size={ICON.sm} />
              {getString("hub-settings-model-add-title")}
            </Button>
          </div>
          {m.providers.length === 0 && (
            /* 首次使用：向导取代空态文案 — 一屏完成 provider/key/model/
               chat+agent 指派（对标竞品"贴一个 key 即用"的基线)。 */
            <QuickStartWizard onDone={m.refresh} />
          )}
          <div className="hub-settings-card-body">
            {m.providers.length > 0 && visibleProviders.length === 0 && (
              <EmptyState
                className="usage-empty-compact"
                desc={getString("hub-settings-no-providers")}
              />
            )}
            {visibleProviders.length > 0 &&
              visibleProviders.map((p) => {
                // OAuth 会话型（authMode ≠ api_key：Copilot/Codex/已登录的 Google）；
                // openrouter 等取 key 型保持 api_key，另行判断。
                const isOAuth = !!p.authMode && p.authMode !== "api_key";
                const isOAuthKeyProvider = OAUTH_KEY_ACQUISITION_IDS.has(p.id);
                // v1.60：配置状态统一——key 有无即配置与否（ApiKeyInput hasValue 同语义），
                // API-key 型不再无状态指示；OAuth 专属文案退役。
                const configured = !!(p.apiKey && p.apiKey.trim());
                const providerModels = m.models.filter(
                  (mm) => mm.providerId === p.id,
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
                          {/* v1.60：adapter 降为名称的灰色文字后缀（徽章盒退役，§23 去盒化） */}
                          <span className="hub-provider-card-adapter">
                            {p.adapter}
                          </span>
                        </span>
                        <span
                          className="hub-status"
                          data-tone={configured ? "ok" : "inactive"}
                        >
                          {configured && (
                            <span className="hub-status-dot" aria-hidden="true" />
                          )}
                          {configured
                            ? getString("hub-settings-provider-configured")
                            : getString("hub-settings-key-empty")}
                        </span>
                      </Button>
                      <div className="hub-provider-card-actions">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive"
                          onClick={(e) => {
                            e.stopPropagation();
                            void m.deleteProvider(p);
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
                          OAuth 会话型只读；登录/登出/重新登录在下方动作行。*/}
                        <div className="hub-provider-apikey-row">
                          <ApiKeyInput
                            labelText={getString(
                              "hub-settings-provider-api-key",
                            )}
                            value={p.apiKey ?? ""}
                            badAscii={
                              !!p.apiKey && /[^\x20-\x7E]/.test(p.apiKey)
                            }
                            readOnly={isOAuth}
                            placeholderText={
                              isOAuth
                                ? getString("hub-settings-oauth-hint")
                                : undefined
                            }
                            onCommit={(v) => m.commitProviderApiKey(p, v)}
                          />
                        </div>

                        {/* Google 高级路径（官方合规 OAuth）：API-key 模式下提供
                            client id 输入 + 登录；登录后翻转为会话型 UI。 */}
                        {p.id === "google" && !isOAuth && (
                          <div className="hub-provider-apikey-row">
                            <label className="hub-settings-form-row">
                              <span className="hub-settings-form-label">
                                {getString(
                                  "hub-settings-google-clientid-label",
                                )}
                              </span>
                              <Input
                                className="hub-settings-form-input"
                                value={
                                  googleIdDraft ?? m.googleClientId ?? ""
                                }
                                placeholder={getString(
                                  "hub-settings-google-clientid-hint",
                                )}
                                onChange={(e) =>
                                  setGoogleIdDraft(e.target.value)
                                }
                                onBlur={() => {
                                  if (googleIdDraft !== null) {
                                    void m.commitGoogleClientId(
                                      googleIdDraft,
                                    );
                                    setGoogleIdDraft(null);
                                  }
                                }}
                              />
                            </label>
                          </div>
                        )}

                        {(isOAuth || isOAuthKeyProvider || p.id === "google") && (
                          <div className="hub-settings-actions">
                            {isOAuth ? (
                              m.oauthStatus[p.id] ? (
                                <>
                                  <span
                                    className="hub-status"
                                    data-tone="ok"
                                  >
                                    {getString(
                                      "hub-settings-oauth-signed-in",
                                    )}
                                  </span>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={m.oauthBusy !== null}
                                    onClick={() => void m.loginOAuth(p.id)}
                                  >
                                    {getString(
                                      "hub-settings-oauth-relogin",
                                    )}
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={m.oauthBusy !== null}
                                    onClick={() => void m.logoutOAuth(p.id)}
                                  >
                                    {getString("hub-settings-oauth-logout")}
                                  </Button>
                                </>
                              ) : (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={m.oauthBusy !== null}
                                  onClick={() => void m.loginOAuth(p.id)}
                                >
                                  {getString("hub-settings-oauth-login")}
                                </Button>
                              )
                            ) : p.id === "google" ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={
                                  m.oauthBusy !== null || !m.googleClientId
                                }
                                onClick={() => void m.loginOAuth(p.id)}
                              >
                                {getString("hub-settings-google-signin")}
                              </Button>
                            ) : m.oauthStatus[p.id] ? (
                              <>
                                <span className="hub-status" data-tone="ok">
                                  {getString(
                                    "hub-settings-openrouter-oauth-signed-in",
                                  )}
                                </span>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={m.oauthBusy !== null}
                                  onClick={() => void m.logoutOAuth(p.id)}
                                >
                                  {getString("hub-settings-oauth-logout")}
                                </Button>
                              </>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={m.oauthBusy !== null}
                                onClick={() => void m.loginOAuth(p.id)}
                              >
                                {getString("hub-wizard-openrouter-signin")}
                              </Button>
                            )}
                          </div>
                        )}

                        {/* v1.60：模型节标签（§23.6 overline 制式）——头行裸计数移除后，计数在此承载 */}
                        <div className="hub-overline hub-provider-models-label">
                          {getString("hub-settings-models-label")}
                          <span className="hub-section-count">
                            {providerModels.length}
                          </span>
                        </div>
                        {visibleModels.length === 0 ? (
                          <EmptyState
                            className="usage-empty-compact"
                            desc={getString("hub-settings-no-models")}
                          />
                        ) : (
                          <div className="hub-model-list">
                            {visibleModels.map((model) => {
                              const isChatDefault = m.featureModels.chat === model.id;
                              return (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  key={model.id}
                                  className="hub-model-list-row"
                                  aria-label={model.name}
                                  onClick={() => m.setEditingModel(model)}
                                >
                                  <span className="hub-model-list-name">
                                    {model.name}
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
                                  {/* v1.60：modelId 移出列表行——详情弹窗已有 Model ID 字段，行上只留名称+能力 */}
                                  <span className="hub-model-list-caps">
                                    {(model.capabilities ?? [])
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
                  ? m.featureModels.embedding
                  : m.featureModels[feature];
              let options: { value: string; label: string }[];
              if (feature === "embedding") {
                options = [
                  // API models from OpenAI-compatible providers (any can do /v1/embeddings)
                  ...m.models
                    .filter((mm) => {
                      const prov = m.providers.find((p) => p.id === mm.providerId);
                      return prov?.adapter === "openai";
                    })
                    .map((mm) => ({ value: mm.id, label: mm.name })),
                  // Local ONNX models (offline fallback, marked)
                  ...m.embeddingModels.map((mn) => ({
                    value: mn,
                    label: `[${getString("hub-settings-model-local")}] ${mn}`,
                  })),
                ];
              } else {
                const cap = m.capRowsByFeature[feature];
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
                  options = m.models
                    .filter((mm) => (mm.capabilities ?? []).includes(feature))
                    .map((mm) => ({
                      value: mm.id,
                      label: `${mm.name} (${mm.modelId})`,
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
                    onChange={(v) => m.setFeatureModel(feature, v)}
                    options={[{ value: "", label: getString("hub-settings-select-none") }, ...options]}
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
                  m.featureModels.embedding?.startsWith("Xenova/")
                    ? m.featureModels.embedding
                    : ""
                }
                onChange={(v) => {
                  if (v) m.setFeatureModel("embedding", v);
                }}
                options={[
                  { value: "", label: getString("hub-settings-select-none") },
                  ...LOCAL_EMBEDDING_MODELS.map((mn) => ({
                    value: mn,
                    label: m.embeddingModels.includes(mn)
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
                disabled={m.embeddingBusy !== null || !m.embeddingTarget}
                onClick={m.handleEmbeddingDownload}
              >
                {m.embeddingBusy === "download"
                  ? m.embeddingProgress
                  : getString("pref-embedding-local-download")}
              </Button>
              <Button
                variant="destructive"
                size="sm"
                disabled={m.embeddingBusy !== null || !m.embeddingTarget}
                onClick={m.handleEmbeddingDelete}
              >
                {getString("pref-embedding-local-delete")}
              </Button>
            </div>
          </div>
        </Card>

        {/* ---- Model Dialog (add/edit) ---- */}
        {(m.editingModel !== null || m.isAddingModel) && (
          <ModelDialog
            mode={m.isAddingModel ? "add" : "edit"}
            model={m.editingModel}
            providers={m.providers}
            onClose={() => {
              m.setEditingModel(null);
              m.setIsAddingModel(false);
            }}
            onCommitField={m.commitModelField}
            onAddModel={m.handleAddModel}
            onDelete={
              m.editingModel
                ? async () => {
                    await m.deleteModel(m.editingModel!);
                  }
                : undefined
            }
          />
        )}
      </section>
    </ErrorBoundary>
  );
}
