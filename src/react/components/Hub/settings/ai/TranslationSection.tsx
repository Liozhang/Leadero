/**
 * TranslationSection — translate.enabled / translate.auto / translate.maxChars
 * + translation engine selector (AI / Google / Bing / DeepL / Custom API).
 *
 * 消费时机：A 类（readerSections.ts 和 ToolManager 每次读）。
 */
import { Card } from "@/components/ui/card";
import React, { useCallback, useEffect, useState } from "react";
import { getString } from "../../../../utils/locale";
import { hubRequest } from "../../../../utils/hubBridge";
import { toErrorMessage } from "../../../../utils/error";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "../shared/SectionHeader";
import { useToast } from "@/components/ui/toast";
import { Select } from "@/components/ui/select";
import { ToggleField, NumberField, SelectField, TextField } from "../shared/PrefFields";
import { usePref } from "../../../../hooks/usePref";
import EmptyState from "@/components/ui/EmptyState";

/** getAllModelsFull 返回的模型行子集（仅取翻译模型选择需要的字段）。 */
interface ModelRow {
  id: string;
  name: string;
  modelId: string;
  capabilities?: string[];
}

export function TranslationSection(): React.ReactElement {
  const [engineType] = usePref<string>("translate.engineType", "ai");
  const toast = useToast();
  const [models, setModels] = useState<ModelRow[]>([]);
  const [transModelId, setTransModelId] = useState<string>("");
  const [loadError, setLoadError] = useState<string | null>(null);

  // 翻译模型指派（ai.selection.translation）：仅在 AI 引擎下需要。
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      hubRequest<ModelRow[]>("config.getAllModelsFull"),
      hubRequest<string>("config.getModelForFeature", {
        feature: "translation",
      }),
    ])
      .then(([m, current]) => {
        if (cancelled) return;
        setModels(m ?? []);
        setTransModelId(current ?? "");
      })
      .catch((e) => {
        if (!cancelled)
          setLoadError(
            toErrorMessage(e, getString("hub-settings-load-failed")),
          );
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setTransModel = useCallback(
    async (modelId: string) => {
      try {
        await hubRequest("settings.setFeatureModel", {
          feature: "translation",
          modelId,
        });
        setTransModelId(modelId);
      } catch (e) {
        toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
      }
    },
    [toast],
  );

  const showGoogle = engineType === "google";
  const showBing = engineType === "bing";
  const showDeepL = engineType === "deepl";
  const showCustom = engineType === "custom";
  const isZoteroPdfTranslateAvailable =
    typeof (Zotero as any)?.PDFTranslate?.api?.translate === "function";

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-translation">
        <SettingsSectionHeader
          title={getString("hub-settings-section-translation")}
          desc={getString("hub-settings-desc-translation")}
        />
        {loadError && (
          <EmptyState
            title={getString("hub-settings-load-failed")}
            desc={loadError}
          />
        )}
        <Card className="hub-settings-card">
          {/* v1.52（2026-08-22 审计批）：单卡巨石 → 通用/引擎两卡拆节（v1.49 deferred 项） */}
          <div className="hub-settings-card-title">
            {getString("hub-settings-translation-card-general")}
          </div>
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="translate.enabled"
              labelKey="pref-translate-section-enabled"
            />
            <ToggleField
              prefKey="translate.auto"
              labelKey="pref-translate-auto"
            />
            <NumberField
              prefKey="translate.maxChars"
              labelKey="pref-translate-maxchars"
              defaultValue={10000}
              min={100}
              max={50000}
              step={100}
            />

          </div>
        </Card>

        <Card className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("pref-translate-engine-type")}
          </div>
          <div className="hub-settings-card-body">
            <SelectField
              prefKey="translate.engineType"
              labelKey="pref-translate-engine-type"
              defaultValue="ai"
              options={[
                {
                  value: "ai",
                  label: getString("pref-translate-engine-ai"),
                },
                {
                  value: "google",
                  label:
                    getString("pref-translate-engine-google"),
                },
                {
                  value: "bing",
                  label:
                    getString("pref-translate-engine-bing"),
                },
                {
                  value: "deepl",
                  label: getString("pref-translate-engine-deepl"),
                },
                {
                  value: "custom",
                  label:
                    getString("pref-translate-engine-custom"),
                },
                {
                  value: "zotero-pdf-translate",
                  label: isZoteroPdfTranslateAvailable
                    ? getString("pref-translate-engine-zotero-pdf-translate")
                    : getString(
                        "pref-translate-engine-zotero-pdf-translate-missing",
                      ),
                },
              ]}
            />

            {engineType === "ai" && (
              <>
                <label className="hub-settings-form-row">
                  <span className="hub-settings-form-label">
                    {getString("hub-translation-model")}
                  </span>
                  <Select
                    className="hub-settings-form-select"
                    value={transModelId}
                    onChange={setTransModel}
                    options={[
                      {
                        value: "",
                        label: getString("hub-translation-model-none"),
                      },
                      ...models
                        .filter((m) =>
                          (m.capabilities ?? []).includes("translation"),
                        )
                        .map((m) => ({
                          value: m.id,
                          label: `${m.name} (${m.modelId})`,
                        })),
                    ]}
                  />
                </label>
                <p className="hub-settings-hint">
                  {getString("hub-translation-model-hint")}
                </p>
              </>
            )}

            {showGoogle && (
              <TextField
                prefKey="translate.google.apiKey"
                labelKey="pref-translate-engine-google-key"
                password
              />
            )}

            {showBing && (
              <>
                <TextField
                  prefKey="translate.bing.apiKey"
                  labelKey="pref-translate-engine-bing-key"
                  password
                />
                <TextField
                  prefKey="translate.bing.region"
                  labelKey="pref-translate-engine-bing-region"
                />
              </>
            )}

            {showDeepL && (
              <>
                <TextField
                  prefKey="translate.deepl.apiKey"
                  labelKey="pref-translate-engine-deepl-key"
                  password
                />
                <ToggleField
                  prefKey="translate.deepl.useFree"
                  labelKey="pref-translate-engine-deepl-free"
                />
              </>
            )}

            {showCustom && (
              <>
                <TextField
                  prefKey="translate.custom.apiUrl"
                  labelKey="pref-translate-engine-custom-url"
                />
                <TextField
                  prefKey="translate.custom.apiKey"
                  labelKey="pref-translate-engine-custom-key"
                  password
                />
                <TextField
                  prefKey="translate.custom.model"
                  labelKey="pref-translate-engine-custom-model"
                />
              </>
            )}

            {engineType === "zotero-pdf-translate" && (
              <p className="hub-settings-hint">
                {getString("pref-translate-engine-zotero-pdf-translate-desc")}
              </p>
            )}
          </div>
        </Card>
      </section>
    </ErrorBoundary>
  );
}
