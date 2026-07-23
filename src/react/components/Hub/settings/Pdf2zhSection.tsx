/**
 * Pdf2zhSection — pdf2zh.* 9 字段 + 3 action 按钮（detect/install/test）。
 * 消费时机：A 类（pdf2zhAdapter 每次翻译读；enabled 在 splitViewFactory 每次右键读）。
 *
 * 按钮：原生实现用 PythonEnvManager（含 Prompt/ProgressWindow）。Hub 里走
 * pdf2zh.detect/install/test bridge case（host 侧处理），返回 {success, message}。
 * 注：Phase B1 暂不实现 install（依赖 ProgressWindow + 多步交互），只做 detect/test。
 * install 留 Phase B2（与 PromptTemplates/Tools 一起做）。
 *
 * service / langIn / langOut 选项：原生 XHTML 硬编码中文 label（非 FTL key），这里同样直接传字符串。
 */
import React, { useCallback, useState } from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "../../ui/ErrorBoundary";
import { ToggleField, TextField, SelectField, NumberField } from "./PrefFields";
import { hubRequest } from "../../../utils/hubBridge";
import { useToast } from "../../ui/Toast";
import { Badge } from "../../ui/Badge";

const SERVICE_OPTIONS = [
  { value: "bing", label: "Bing (免费)" },
  { value: "google", label: "Google (免费，需翻墙)" },
  { value: "openai", label: "OpenAI / 兼容 API" },
  { value: "deepl", label: "DeepL" },
  { value: "deepseek", label: "DeepSeek" },
  { value: "ollama", label: "Ollama (本地)" },
  { value: "gemini", label: "Gemini" },
  { value: "silicon", label: "硅基流动" },
  { value: "zhipu", label: "智谱" },
];

const LANG_IN_OPTIONS = [
  { value: "en", label: "English" },
  { value: "auto", label: "Auto" },
];

const LANG_OUT_OPTIONS = [
  { value: "zh", label: "中文" },
  { value: "ja", label: "日本語" },
  { value: "ko", label: "한국어" },
  { value: "fr", label: "Français" },
  { value: "de", label: "Deutsch" },
  { value: "es", label: "Español" },
];

export function Pdf2zhSection(): React.ReactElement {
  const toast = useToast();
  const [detecting, setDetecting] = useState(false);

  const handleDetect = useCallback(async () => {
    setDetecting(true);
    try {
      // 复用 pdf2zh.test 桥（同样调 PythonEnvManager.checkReady 并返回状态）
      const res = await hubRequest<{ success: boolean; message?: string }>(
        "pdf2zh.test",
      );
      if (!res) return;
      if (res.success) {
        toast.success(res.message || "OK");
      } else {
        toast.warning(res.message || "Not ready");
      }
    } catch (e: any) {
      toast.error(e?.message || "Detect failed");
    } finally {
      setDetecting(false);
    }
  }, [toast]);

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-pdf2zh">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("hub-settings-section-pdf2zh")}
          </h2>
        </header>

        <div className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-section-pdf2zh")}
          </div>
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="pdf2zh.enabled"
              labelKey="pref-pdf2zh-enabled"
            />
            <SelectField
              prefKey="pdf2zh.service"
              labelKey="pref-pdf2zh-service"
              defaultValue="bing"
              options={SERVICE_OPTIONS}
            />
            <TextField prefKey="pdf2zh.model" labelKey="pref-pdf2zh-model" />
            <TextField
              prefKey="pdf2zh.apiKey"
              labelKey="pref-pdf2zh-api-key"
              password
            />
            <TextField
              prefKey="pdf2zh.baseUrl"
              labelKey="pref-pdf2zh-base-url"
            />
            <SelectField
              prefKey="pdf2zh.langIn"
              labelKey="pref-pdf2zh-lang-in"
              defaultValue="en"
              options={LANG_IN_OPTIONS}
            />
            <SelectField
              prefKey="pdf2zh.langOut"
              labelKey="pref-pdf2zh-lang-out"
              defaultValue="zh"
              options={LANG_OUT_OPTIONS}
            />
            <TextField
              prefKey="pdf2zh.pypiMirror"
              labelKey="pref-pdf2zh-pypi-mirror"
              defaultValue="https://pypi.org/simple/"
            />
            <NumberField
              prefKey="pdf2zh.timeout"
              labelKey="pref-timeout-label"
              defaultValue={1800}
              min={60}
              max={7200}
              step={60}
            />
          </div>
        </div>

        <div className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-section-pdf2zh-env")}
          </div>
          <div className="hub-settings-card-body">
            <div className="hub-settings-actions">
              <button
                type="button"
                className="hub-settings-action-btn"
                onClick={handleDetect}
                disabled={detecting}
              >
                {detecting && (
                  <Badge tone="info" spinner>
                    {getString("common-loading")}
                  </Badge>
                )}
                {getString("pref-pdf2zh-detect")}
              </button>
              {/* test 按钮已移除：原实现只复用 checkReady 不真做翻译，与"测试"语义不符。
                  环境检测由 detect 按钮覆盖；实际翻译验证由用户在 PDF 上触发即可。 */}
              {/* install 按钮留 Phase 后续（依赖 ProgressWindow 多步交互） */}
            </div>
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
}
