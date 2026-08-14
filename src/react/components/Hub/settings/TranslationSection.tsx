/**
 * TranslationSection — translate.enabled / translate.auto / translate.maxChars
 * + translation engine selector (AI / Google / Bing / DeepL / Custom API).
 *
 * 消费时机：A 类（readerSections.ts 和 ToolManager 每次读）。
 */
import React, { useCallback, useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import { hubRequest } from "../../../utils/hubBridge";
import { toErrorMessage } from "../../../utils/error";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { useToast } from "@/components/ui/Toast";
import { Select } from "@/components/ui/select";
import { ToggleField, NumberField, SelectField, TextField } from "./PrefFields";
import { usePref } from "../../../hooks/usePref";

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

  // 翻译模型指派（ai.selection.translation）：仅在 AI 引擎下需要。
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      hubRequest<ModelRow[]>("config.getAllModelsFull").catch(
        () => [] as ModelRow[],
      ),
      hubRequest<string>("config.getModelForFeature", {
        feature: "translation",
      }).catch(() => ""),
    ]).then(([m, current]) => {
      if (cancelled) return;
      setModels(m ?? []);
      setTransModelId(current ?? "");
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
        toast.error(
          toErrorMessage(e, getString("hub-settings-save-failed")),
        );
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
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("hub-settings-section-translation")}
          </h2>
        </header>
        <p className="hub-settings-view-desc">
          {getString("hub-settings-desc-translation")}
        </p>
        <div className="hub-settings-card">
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

            <SelectField
              prefKey="translate.engineType"
              labelKey="pref-translate-engine-type"
              defaultValue="ai"
              options={[
                {
                  value: "ai",
                  label: getString("pref-translate-engine-ai") || "AI Model",
                },
                {
                  value: "google",
                  label:
                    getString("pref-translate-engine-google") ||
                    "Google Translate",
                },
                {
                  value: "bing",
                  label:
                    getString("pref-translate-engine-bing") ||
                    "Bing Translator",
                },
                {
                  value: "deepl",
                  label: getString("pref-translate-engine-deepl") || "DeepL",
                },
                {
                  value: "custom",
                  label:
                    getString("pref-translate-engine-custom") || "Custom API",
                },
                {
                  value: "zotero-pdf-translate",
                  label: isZoteroPdfTranslateAvailable
                    ? getString("pref-translate-engine-zotero-pdf-translate") ||
                      "Zotero PDF Translate"
                    : (getString(
                        "pref-translate-engine-zotero-pdf-translate",
                      ) || "Zotero PDF Translate") + " （未安装）",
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
              />
            )}

            {showBing && (
              <>
                <TextField
                  prefKey="translate.bing.apiKey"
                  labelKey="pref-translate-engine-bing-key"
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
                />
                <TextField
                  prefKey="translate.custom.model"
                  labelKey="pref-translate-engine-custom-model"
                />
              </>
            )}

            {engineType === "zotero-pdf-translate" && (
              <p className="hub-settings-hint">
                {getString("pref-translate-engine-zotero-pdf-translate-desc") ||
                  "Translation provided by zotero-pdf-translate plugin. Configure API keys and engines in its preferences."}
              </p>
            )}
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
