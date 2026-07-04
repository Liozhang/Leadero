/**
 * PDF Download 设置面板绑定（P0-B Task 7）。
 * - 出版商配置数量（publishers-status，带 $count）
 * - 批量下载并发数（pdfDownload.batchWorkers，1-20 clamp）
 * - 三类机构登录（webvpn/carsi/ezproxy）：配置字段 + 登录/登出按钮 + 内联状态
 *
 * 反馈用 showFeedback（内联 connection-message，比 modal 轻）；登出用 Services.prompt.confirm
 * （破坏性操作给 modal 确认）。manager 来自 servicesInit 挂载的 institutionalManager 单例。
 */
import { getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import { getString } from "../../utils/locale";
import { NULL_WIN, showFeedback } from "./prefUtils";
import { institutionalManager } from "../../core/metadata/PDFFinderInstitutional";
import { PUBLISHER_PROFILES } from "../../core/metadata/PDFFinderPublishers";
import type { LoginType, InstitutionalConfig } from "../../core/metadata/PDFFinderInstitutional";

const PREFIX = "zotero-prefpane-leadero";

/** 各类型对应的配置字段名（pref key 段 + DOM id 段）。 */
const TYPE_FIELD: Record<LoginType, keyof InstitutionalConfig> = {
  webvpn: "school",
  carsi: "idp",
  ezproxy: "url",
};

/** 各类型在反馈文案里的展示名（注入 { $type }）。 */
const TYPE_LABEL: Record<LoginType, string> = {
  webvpn: "WebVPN",
  carsi: "CARSI",
  ezproxy: "EZproxy",
};

/** 各类型配置输入框的 DOM id 后缀。 */
const FIELD_SUFFIX: Record<LoginType, string> = {
  webvpn: "webvpn-school",
  carsi: "carsi-idp",
  ezproxy: "ezproxy-url",
};

function readConfig(type: LoginType): InstitutionalConfig {
  const value = (getPrefDynamic(`institutional.${type}.${TYPE_FIELD[type]}`) as string) || "";
  return {
    school: type === "webvpn" ? value : "",
    idp: type === "carsi" ? value : "",
    url: type === "ezproxy" ? value : "",
  };
}

function bindInstitutionalGroup(doc: Document, type: LoginType): void {
  // 配置字段绑定
  const input = doc.getElementById(`${PREFIX}-${FIELD_SUFFIX[type]}`) as HTMLInputElement | null;
  if (input) {
    const prefKey = `institutional.${type}.${TYPE_FIELD[type]}`;
    input.value = (getPrefDynamic(prefKey) as string) || "";
    input.addEventListener("change", () => setPrefDynamic(prefKey, input.value));
  }

  const loginBtn = doc.getElementById(`${PREFIX}-${type}-login-btn`) as HTMLElement | null;
  const logoutBtn = doc.getElementById(`${PREFIX}-${type}-logout-btn`) as HTMLElement | null;
  const statusId = `${PREFIX}-${type}-status`;
  if (!loginBtn || !logoutBtn) return;

  const updateVisibility = (): void => {
    const loggedIn = institutionalManager.isLoggedIn(type);
    loginBtn.style.display = loggedIn ? "none" : "";
    logoutBtn.style.display = loggedIn ? "" : "none";
    showFeedback(
      doc,
      statusId,
      loggedIn
        ? getString("pref-institutional-login-success", { args: { type: TYPE_LABEL[type] } })
        : "",
      false,
    );
  };
  updateVisibility();

  loginBtn.addEventListener("command", async () => {
    const config = readConfig(type);
    if (type === "webvpn" && !config.school) {
      showFeedback(
        doc,
        statusId,
        getString("pref-institutional-login-failed", {
          args: { type: TYPE_LABEL[type], reason: "no school" },
        }),
        true,
      );
      return;
    }
    showFeedback(doc, statusId, "...", false);
    const result = await institutionalManager.startLogin(type, config);
    if (result.success) {
      showFeedback(
        doc,
        statusId,
        getString("pref-institutional-login-success", { args: { type: TYPE_LABEL[type] } }),
        false,
      );
    } else {
      const reasonKey =
        result.reason === "timeout"
          ? "pref-institutional-login-timeout"
          : result.reason === "cancelled"
            ? "pref-institutional-login-cancelled"
            : "pref-institutional-login-failed";
      showFeedback(
        doc,
        statusId,
        getString(reasonKey, { args: { type: TYPE_LABEL[type], reason: result.reason } }),
        true,
      );
    }
    updateVisibility();
  });

  logoutBtn.addEventListener("command", async () => {
    const confirmed = (Services as any).prompt.confirm(
      NULL_WIN,
      "Leadero",
      getString("pref-institutional-logout-confirm", { args: { type: TYPE_LABEL[type] } }),
    );
    if (!confirmed) return;
    await institutionalManager.logout(type, readConfig(type));
    showFeedback(
      doc,
      statusId,
      getString("pref-institutional-logout-success", { args: { type: TYPE_LABEL[type] } }),
      false,
    );
    updateVisibility();
  });
}

export function bindPdfDownloadPrefs(doc: Document): void {
  // 出版商配置数量（$count）
  const statusEl = doc.getElementById(`${PREFIX}-pdf-publishers-status`);
  if (statusEl) {
    statusEl.textContent = getString("pref-pdf-download-publishers-status", {
      args: { count: PUBLISHER_PROFILES.length },
    });
  }

  // 批量下载并发数（1-20 clamp）
  const workers = doc.getElementById(`${PREFIX}-pdf-batch-workers`) as HTMLInputElement | null;
  if (workers) {
    workers.value = String((getPrefDynamic("pdfDownload.batchWorkers") as number | undefined) ?? 5);
    workers.addEventListener("input", () => {
      const n = Number(workers.value);
      const clamped = Number.isFinite(n) ? Math.max(1, Math.min(20, Math.trunc(n))) : 5;
      setPrefDynamic("pdfDownload.batchWorkers", clamped);
    });
  }

  // 三类机构登录
  bindInstitutionalGroup(doc, "webvpn");
  bindInstitutionalGroup(doc, "carsi");
  bindInstitutionalGroup(doc, "ezproxy");
}
