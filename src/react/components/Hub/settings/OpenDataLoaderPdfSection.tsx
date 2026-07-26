/**
 * OpenDataLoaderPdfSection — pdfParser.opendataloader.* 字段（兼容旧 pref key）。
 *
 * 消费时机细分：
 *  - 大部分字段（timeout/table/returnImages/useStructTree）：
 *    A 类，OpenDataLoaderPdfClient.loadConfig 每次解析时读 → 走 setGlobalParam（默认）
 *  - pdfParser.opendataloader.autoWatch：B 类，进 AutoAnalyzer.config 缓存 → 走 setAutoAnalyzerParam
 *
 * 之前所有字段都走 setAutoAnalyzerParam 触发多余 reload，已精化：只 autoWatch 走专用路径。
 */
import React from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "../../ui/ErrorBoundary";
import { ToggleField, NumberField, SelectField } from "./PrefFields";

export function OpenDataLoaderPdfSection(): React.ReactElement {
  // autoWatch 字段进 AutoAnalyzer 缓存，必须走 reload 路径；其他字段实时读走默认 setGlobalParam。
  // 注：原生 XHTML 没暴露 autoWatch UI，Hub 也不暴露（避免误改），但保留 pref 写入路径注释。
  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-opendataloader-pdf">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("pref-model-tab-opendataloader-pdf")}
          </h2>
        </header>
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="pdfParser.opendataloader.enabled"
              labelKey="prefs-opendataloader-pdf-enable"
            />
            <NumberField
              prefKey="pdfParser.opendataloader.timeout"
              labelKey="prefs-opendataloader-pdf-timeout"
              defaultValue={300}
              min={30}
              max={600}
              step={10}
            />
            <SelectField
              prefKey="pdfParser.opendataloader.tableEnable"
              labelKey="prefs-opendataloader-pdf-table"
              defaultValue="default"
              options={[
                {
                  value: "default",
                  label:
                    getString("prefs-opendataloader-pdf-table-default") ||
                    "Default",
                },
                {
                  value: "cluster",
                  label:
                    getString("prefs-opendataloader-pdf-table-cluster") ||
                    "Cluster (better detection)",
                },
              ]}
            />
            <ToggleField
              prefKey="pdfParser.opendataloader.returnImages"
              labelKey="prefs-opendataloader-pdf-images"
            />
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
