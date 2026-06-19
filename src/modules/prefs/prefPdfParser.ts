// ==================== PDF Parser & Discovery Configuration ====================

import { getString } from "../../utils/locale";
import { getPref, setPref, getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import { PREFIX, showConnectionResultGeneric, clearTestStatus, NULL_WIN } from "./prefUtils";

/** Bind a password/text input to a dynamic pref, setting value on load and syncing on input. */
function bindApiKeyField(doc: Document, elementId: string, prefKey: string) {
  const input = doc.getElementById(`${PREFIX}-${elementId}`) as HTMLInputElement | null;
  if (!input) return;
  input.value = (getPrefDynamic(prefKey) as string) || "";
  input.addEventListener("input", () => setPrefDynamic(prefKey, input.value));
}

/** Bind a XUL menulist to a pref, setting value on load and syncing on command event. */
function bindMenulist(doc: Document, elementId: string, prefKey: string, defaultValue: string) {
  const el = doc.getElementById(`${PREFIX}-${elementId}`) as any;
  if (!el) return;
  el.value = (getPref(prefKey as any) as string | null) ?? defaultValue;
  el.addEventListener("command", () => setPref(prefKey as any, el.value));
}

/** Initialize MinerU PDF Parser and Discovery blacklist event bindings. */
export function bindPdfParserAndDiscoveryEvents(doc: Document) {
  // ── PDF Finder Custom Sources ──
  {
    const customSources = doc.getElementById(`${PREFIX}-pdffinder-custom-sources`) as HTMLTextAreaElement | null;
    if (customSources) {
      customSources.value = (getPrefDynamic("pdfFinder.customSources") as string) || "";
      customSources.addEventListener("input", () => setPrefDynamic("pdfFinder.customSources", customSources.value));
    }
  }

  // ── Discovery Blacklist (domains + journals) ──
  {
    const domainsEl = doc.getElementById(`${PREFIX}-discovery-blacklist-domains`) as HTMLTextAreaElement | null;
    const journalsEl = doc.getElementById(`${PREFIX}-discovery-blacklist-journals`) as HTMLTextAreaElement | null;

    function loadBlacklist() {
      const raw = getPref("discovery.blacklist") as string;
      let domains: string[] = [];
      let journals: string[] = [];
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          domains = parsed.domains || [];
          journals = parsed.journals || [];
        } catch { /* ignore corrupt data */ }
      }
      if (domainsEl) domainsEl.value = domains.join("\n");
      if (journalsEl) journalsEl.value = journals.join("\n");
    }

    function saveBlacklist() {
      const domains = (domainsEl?.value || "").split("\n").map(s => s.trim()).filter(Boolean);
      const journals = (journalsEl?.value || "").split("\n").map(s => s.trim()).filter(Boolean);
      setPref("discovery.blacklist", JSON.stringify({ domains, journals }));
    }

    loadBlacklist();
    domainsEl?.addEventListener("input", saveBlacklist);
    journalsEl?.addEventListener("input", saveBlacklist);
  }

  // ── MinerU PDF Parser ──
  {
    const mineruEnabled = doc.getElementById(`${PREFIX}-mineru-enabled`) as HTMLInputElement | null;
    if (mineruEnabled) {
      mineruEnabled.checked = (getPref("pdfParser.mineru.enabled") as boolean) ?? false;
      mineruEnabled.addEventListener("change", () => setPref("pdfParser.mineru.enabled", mineruEnabled.checked));
    }

    const mineruUrl = doc.getElementById(`${PREFIX}-mineru-server-url`) as HTMLInputElement | null;
    if (mineruUrl) {
      mineruUrl.value = (getPref("pdfParser.mineru.serverUrl") as string | null) ?? "http://127.0.0.1:8000";
      mineruUrl.addEventListener("input", () => setPref("pdfParser.mineru.serverUrl", mineruUrl.value));
    }

    bindApiKeyField(doc, "mineru-api-key", "pdfParser.mineru.apiKey");

    bindMenulist(doc, "mineru-backend", "pdfParser.mineru.backend", "hybrid-auto-engine");
    bindMenulist(doc, "mineru-parse-method", "pdfParser.mineru.parseMethod", "auto");

    const mineruFormula = doc.getElementById(`${PREFIX}-mineru-formula`) as HTMLInputElement | null;
    if (mineruFormula) {
      mineruFormula.checked = (getPref("pdfParser.mineru.formulaEnable") as boolean) ?? false;
      mineruFormula.addEventListener("change", () => setPref("pdfParser.mineru.formulaEnable", mineruFormula.checked));
    }

    const mineruTable = doc.getElementById(`${PREFIX}-mineru-table`) as HTMLInputElement | null;
    if (mineruTable) {
      mineruTable.checked = (getPref("pdfParser.mineru.tableEnable") as boolean) ?? false;
      mineruTable.addEventListener("change", () => setPref("pdfParser.mineru.tableEnable", mineruTable.checked));
    }

    const mineruImages = doc.getElementById(`${PREFIX}-mineru-images`) as HTMLInputElement | null;
    if (mineruImages) {
      mineruImages.checked = (getPref("pdfParser.mineru.returnImages") as boolean) ?? false;
      mineruImages.addEventListener("change", () => setPref("pdfParser.mineru.returnImages", mineruImages.checked));
    }

    const mineruTimeout = doc.getElementById(`${PREFIX}-mineru-timeout`) as HTMLInputElement | null;
    if (mineruTimeout) {
      mineruTimeout.value = String((getPref("pdfParser.mineru.timeout") as number | null) ?? 300);
      mineruTimeout.addEventListener("input", () => setPref("pdfParser.mineru.timeout", Number(mineruTimeout.value) || 300));
    }

    // MinerU: Test connection
    const testBtn = doc.getElementById(`${PREFIX}-mineru-test-btn`);
    testBtn?.addEventListener("click", async () => {
      const url = mineruUrl?.value?.trim() || "";
      if (!url) {
        Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-mineru-url-required"));
        return;
      }

      clearTestStatus(doc, `${PREFIX}-mineru-test-status`, `${PREFIX}-mineru-test-message`);
      try {
        const { checkHealth } = await import("../../core/pdf/MinerUClient");
        const result = await checkHealth(url);
        if (result.healthy) {
          const ver = result.version ? ` (v${result.version})` : "";
          showConnectionResultGeneric(doc, `${PREFIX}-mineru-test-status`, `${PREFIX}-mineru-test-message`, true, getString("pref-mineru-connected", { args: { version: ver } }));
        } else {
          Services.prompt.alert(NULL_WIN, "Leadero", result.error || getString("pref-mineru-unhealthy"));
        }
      } catch (e: any) {
        Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || getString("pref-mineru-connect-failed"));
      }
    });
  }
}
