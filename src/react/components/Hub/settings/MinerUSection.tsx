/**
 * MinerUSection — pdfParser.mineru.* 字段。
 *
 * 消费时机细分：
 *  - 大部分字段（serverUrl/apiKey/backend/parseMethod/timeout/formula/table/images）：
 *    A 类，MinerUClient.loadConfig 每次解析时读 → 走 setGlobalParam（默认）
 *  - pdfParser.mineru.autoWatch：B 类，进 AutoAnalyzer.config 缓存 → 走 setAutoAnalyzerParam
 *
 * 之前所有字段都走 setAutoAnalyzerParam 触发多余 reload，已精化：只 autoWatch 走专用路径。
 */
import React from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "../../ui/ErrorBoundary";
import { ToggleField, NumberField, TextField, SelectField } from "./PrefFields";

const BACKEND_OPTIONS = [
  {
    value: "hybrid-auto-engine",
    label: getString("prefs-mineru-engine-auto") || "Auto",
  },
  {
    value: "pipeline",
    label: getString("prefs-mineru-engine-pipeline") || "Pipeline",
  },
  {
    value: "vlm-auto-engine",
    label: getString("prefs-mineru-engine-vlm") || "VLM",
  },
];

const PARSE_OPTIONS = [
  { value: "auto", label: getString("prefs-mineru-parse-auto") || "Auto" },
  { value: "txt", label: getString("prefs-mineru-parse-text") || "Text" },
  { value: "ocr", label: getString("prefs-mineru-parse-ocr") || "OCR" },
];

export function MinerUSection(): React.ReactElement {
  // autoWatch 字段进 AutoAnalyzer 缓存，必须走 reload 路径；其他字段实时读走默认 setGlobalParam。
  // 注：原生 XHTML 没暴露 autoWatch UI，Hub 也不暴露（避免误改），但保留 pref 写入路径注释。
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-mineru">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("pref-model-tab-mineru")}
          </h2>
        </header>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="pdfParser.mineru.enabled"
              labelKey="prefs-mineru-enable"
            />
            <TextField
              prefKey="pdfParser.mineru.serverUrl"
              labelKey="prefs-mineru-server"
            />
            <TextField
              prefKey="pdfParser.mineru.apiKey"
              labelKey="prefs-mineru-api-key"
              password
            />
            <SelectField
              prefKey="pdfParser.mineru.backend"
              labelKey="prefs-mineru-engine"
              defaultValue="hybrid-auto-engine"
              options={BACKEND_OPTIONS}
            />
            <SelectField
              prefKey="pdfParser.mineru.parseMethod"
              labelKey="prefs-mineru-parse-mode"
              defaultValue="auto"
              options={PARSE_OPTIONS}
            />
            <NumberField
              prefKey="pdfParser.mineru.timeout"
              labelKey="prefs-mineru-timeout"
              defaultValue={300}
              min={30}
              max={600}
              step={10}
            />
            <ToggleField
              prefKey="pdfParser.mineru.formulaEnable"
              labelKey="prefs-mineru-formula"
            />
            <ToggleField
              prefKey="pdfParser.mineru.tableEnable"
              labelKey="prefs-mineru-table"
            />
            <ToggleField
              prefKey="pdfParser.mineru.returnImages"
              labelKey="prefs-mineru-images"
            />
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
