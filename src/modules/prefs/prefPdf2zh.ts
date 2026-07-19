/**
 * prefPdf2zh — Settings panel bindings for PDFMathTranslate integration.
 *
 * Mirrors prefPdfParser.ts's pattern: bind prefs to UI controls, wire
 * action buttons (detect python, install pdf2zh, test translation).
 *
 * @module modules/prefs/prefPdf2zh
 */

import { getPref, setPref, getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import { PREFIX, showConnectionResultGeneric, clearTestStatus } from "./prefUtils";

const P = PREFIX; // "zotero-prefpane-leadero"

/** Initialize pdf2zh settings UI: bind prefs + action buttons. */
export async function bindPdf2zhEvents(doc: Document) {
  // ── Bind gated toggle ──
  const enabledCheckbox = doc.getElementById(`${P}-pdf2zh-enabled`) as HTMLInputElement;
  if (enabledCheckbox) {
    enabledCheckbox.checked = (getPrefDynamic("pdf2zh.enabled") as boolean) || false;
    enabledCheckbox.addEventListener("command", () => {
      setPrefDynamic("pdf2zh.enabled", enabledCheckbox.checked);
      updateGating(doc, enabledCheckbox.checked);
    });
    updateGating(doc, enabledCheckbox.checked);
  }

  // ── Bind service menulist ──
  bindMenulistDynamic(doc, "pdf2zh-service", "pdf2zh.service", "google");

  // ── Bind text/password inputs ──
  bindInputDynamic(doc, "pdf2zh-model", "pdf2zh.model");
  bindInputDynamic(doc, "pdf2zh-api-key", "pdf2zh.apiKey");
  bindInputDynamic(doc, "pdf2zh-base-url", "pdf2zh.baseUrl");
  bindInputDynamic(doc, "pdf2zh-pypi-mirror", "pdf2zh.pypiMirror");

  // ── Bind language menulists ──
  bindMenulistDynamic(doc, "pdf2zh-lang-in", "pdf2zh.langIn", "en");
  bindMenulistDynamic(doc, "pdf2zh-lang-out", "pdf2zh.langOut", "zh");

  // ── Action buttons ──
  bindDetectButton(doc);
  bindInstallButton(doc);
  bindTestButton(doc);
}

// ─── Gating ───────────────────────────────────────────────────────────

function updateGating(doc: Document, enabled: boolean) {
  const gated = doc.getElementById(`${P}-pdf2zh-gated`);
  if (!gated) return;
  (gated as any).style.opacity = enabled ? "1" : "0.5";
  (gated as any).style.pointerEvents = enabled ? "auto" : "none";
}

// ─── Binding helpers ──────────────────────────────────────────────────

function bindInputDynamic(doc: Document, elementId: string, prefKey: string) {
  const input = doc.getElementById(`${P}-${elementId}`) as HTMLInputElement | null;
  if (!input) return;
  input.value = (getPrefDynamic(prefKey) as string) || "";
  input.addEventListener("input", () => setPrefDynamic(prefKey, input.value));
}

function bindMenulistDynamic(doc: Document, elementId: string, prefKey: string, defaultValue: string) {
  const el = doc.getElementById(`${P}-${elementId}`) as any;
  if (!el) return;
  const val = (getPrefDynamic(prefKey) as string) || defaultValue;
  el.value = val;
  el.addEventListener("command", () => setPrefDynamic(prefKey, el.value));
}

// ─── Action buttons ───────────────────────────────────────────────────

function bindDetectButton(doc: Document) {
  const btn = doc.getElementById(`${P}-pdf2zh-detect-btn`);
  if (!btn) return;
  btn.addEventListener("command", async () => {
    clearTestStatus(doc, `${P}-pdf2zh-status`, `${P}-pdf2zh-message`);
    showStatus(doc, "checking…", false);
    try {
      const { default: PythonEnvManager } = await import("../../core/pdf/pdf2zh/PythonEnvManager");
      const status = await PythonEnvManager.checkReady();
      if (status.ready) {
        showStatus(doc, `✓ pdf2zh ${status.pdf2zhVersion} 就绪`, true);
      } else {
        // Try detecting system python as fallback info
        showStatus(doc, `⚠ ${status.error || "未就绪"}（点击"安装"按钮配置）`, false);
      }
    } catch (e: any) {
      showStatus(doc, `✗ ${e?.message || e}`, false);
    }
  });
}

function bindInstallButton(doc: Document) {
  const btn = doc.getElementById(`${P}-pdf2zh-install-btn`);
  if (!btn) return;
  btn.addEventListener("command", async () => {
    clearTestStatus(doc, `${P}-pdf2zh-status`, `${P}-pdf2zh-message`);

    // On Windows: offer standalone binary (no Python needed).
    // On macOS/Linux: use venv + pip.
    const isWin = Zotero.platform === "win32";
    const choice = isWin
      ? await (Zotero as any).Prompt.confirm(
          (Zotero as any).getMainWindow(),
          "Leadero: 安装方式",
          "选择安装方式：\n\n" +
          "1. 下载预编译版（推荐）\n" +
          "   无需安装 Python，包含 DocLayout 模型和字体\n" +
          "   下载约 521MB，解压后即用\n\n" +
          "2. 使用本地 Python venv\n" +
          "   需要 Python 3.10+，通过 pip 安装\n" +
          "   适合已有 Python 环境的用户",
          [
            { label: "下载预编译版（推荐）" },
            { label: "使用 Python venv" },
            { label: "取消" },
          ],
        )
      : 1; // macOS/Linux: always venv

    if (choice === 2 || (choice !== 0 && choice !== 1)) return; // Cancel

    const progress = new (Zotero as any).ProgressWindow();
    progress.changeHeadline("Leadero: 安装 pdf2zh…");
    progress.addDescription("开始…");
    progress.show();

    try {
      const { default: PythonEnvManager } = await import("../../core/pdf/pdf2zh/PythonEnvManager");

      let status;
      if (choice === 0) {
        // Download standalone binary (Windows, recommended)
        progress.addDescription("下载预编译版（约 521MB，含模型和字体）…");
        await PythonEnvManager.downloadStandalone(true, (msg) => {
          progress.addDescription(msg);
        });
        status = await PythonEnvManager.checkReady();
      } else {
        // Create venv + pip install
        progress.addDescription("创建 Python venv + pip install…");
        const mirror = (getPrefDynamic("pdf2zh.pypiMirror") as string) || "";
        status = await PythonEnvManager.fullSetup(mirror || undefined, (msg) => {
          progress.addDescription(msg);
        });
      }

      if (status.ready) {
        progress.addDescription(`✓ pdf2zh ${status.pdf2zhVersion} 安装成功`);
        showStatus(doc, `✓ pdf2zh ${status.pdf2zhVersion} 就绪`, true);
      } else {
        progress.addDescription("⚠ 安装完成但验证失败: " + (status.error || ""));
        showStatus(doc, `⚠ ${status.error}`, false);
      }
      (progress as any).startCloseTimer?.(5000);
    } catch (e: any) {
      const rawMsg = e?.message || String(e);
      const friendly = friendlyError(rawMsg);
      progress.addDescription("✗ " + friendly);
      (progress as any).startCloseTimer?.(10000);
      showStatus(doc, `✗ ${friendly}`, false);
      // Also show an alert dialog for critical errors
      if (friendly.includes("网络") || friendly.includes("Python") || friendly.includes("未找到")) {
        (Zotero as any).alert?.("Leadero 安装失败", friendly);
      }
    }
  });
}

/**
 * Convert raw error messages to user-friendly Chinese explanations.
 */
function friendlyError(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes("network") || m.includes("timeout") || m.includes("timed out") ||
      m.includes("连接至服务器") || m.includes("econnreset") || m.includes("socket"))
    return "网络错误：无法连接到下载服务器。请检查网络连接后重试。\n（可能需要科学上网访问 GitHub）";
  if (m.includes("not found") || m.includes("enoent") || m.includes("未找到") ||
      m.includes("does not exist") || m.includes("not a directory"))
    return "文件未找到：" + msg.slice(0, 100);
  if (m.includes("python") || m.includes("venv") || m.includes("pip"))
    return "Python 环境错误：" + msg.slice(0, 150) + "\n请确保已安装 Python 3.10+ 并在 PATH 中";
  if (m.includes("permission") || m.includes("denied") || m.includes("access"))
    return "权限不足：" + msg.slice(0, 100) + "\n请尝试以管理员身份运行 Zotero";
  if (m.includes("disk") || m.includes("space") || m.includes("磁盘"))
    return "磁盘空间不足，需要至少 1GB 可用空间";
  if (m.includes("checksum") || m.includes("sha") || m.includes("corrupt"))
    return "下载文件损坏，请重试";
  if (msg.length > 200)
    return msg.slice(0, 200) + "…";
  return msg;
}

function bindTestButton(doc: Document) {
  const btn = doc.getElementById(`${P}-pdf2zh-test-btn`);
  if (!btn) return;
  btn.addEventListener("command", async () => {
    clearTestStatus(doc, `${P}-pdf2zh-status`, `${P}-pdf2zh-message`);
    showStatus(doc, "测试翻译（1 页）…", false);
    try {
      // Use a tiny test: run pdf2zh on a 1-page PDF and check output.
      // For now, just check readiness + report config.
      const { default: PythonEnvManager } = await import("../../core/pdf/pdf2zh/PythonEnvManager");
      const status = await PythonEnvManager.checkReady();
      const service = (getPrefDynamic("pdf2zh.service") as string) || "google";
      const langOut = (getPrefDynamic("pdf2zh.langOut") as string) || "zh";
      if (status.ready) {
        showStatus(doc, `✓ 就绪 (${status.pdf2zhVersion}), service=${service}, lang=${langOut}. 右键 PDF 测试实际翻译`, true);
      } else {
        showStatus(doc, `✗ 环境未就绪: ${status.error}`, false);
      }
    } catch (e: any) {
      showStatus(doc, `✗ ${e?.message || e}`, false);
    }
  });
}

function showStatus(doc: Document, message: string, success: boolean) {
  showConnectionResultGeneric(doc, `${P}-pdf2zh-status`, `${P}-pdf2zh-message`, success, message);
}
