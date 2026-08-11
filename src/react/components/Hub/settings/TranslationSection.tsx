/**
 * TranslationSection — translate.enabled / translate.auto / translate.maxChars
 * + translation engine selector (AI / Google / Bing / DeepL / Custom API).
 *
 * 消费时机：A 类（readerSections.ts 和 ToolManager 每次读）。
 */
import React from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { ToggleField, NumberField, SelectField, TextField } from "./PrefFields";
import { usePref } from "../../../hooks/usePref";

export function TranslationSection(): React.ReactElement {
  const [engineType] = usePref<string>("translate.engineType", "ai");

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
