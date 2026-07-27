// ==================== PDF Parser & Discovery Configuration ====================

import { getString } from "../../utils/locale";
import {
  getPref,
  setPref,
  getPrefDynamic,
  setPrefDynamic,
} from "../../utils/prefs";
import {
  PREFIX,
  showConnectionResultGeneric,
  clearTestStatus,
  NULL_WIN,
} from "./prefUtils";

/** Initialize OpenDataLoader PDF Parser and Discovery blacklist event bindings. */
export function bindPdfParserAndDiscoveryEvents(doc: Document) {
  // ── PDF Finder Custom Sources ──
  {
    const customSources = doc.getElementById(
      `${PREFIX}-pdffinder-custom-sources`,
    ) as HTMLTextAreaElement | null;
    if (customSources) {
      customSources.value =
        (getPrefDynamic("pdfFinder.customSources") as string) || "";
      customSources.addEventListener("input", () =>
        setPrefDynamic("pdfFinder.customSources", customSources.value),
      );
    }
  }

  // ── Discovery Blacklist (domains + journals) ──
  {
    const domainsEl = doc.getElementById(
      `${PREFIX}-discovery-blacklist-domains`,
    ) as HTMLTextAreaElement | null;
    const journalsEl = doc.getElementById(
      `${PREFIX}-discovery-blacklist-journals`,
    ) as HTMLTextAreaElement | null;

    function loadBlacklist() {
      const raw = getPref("discovery.blacklist") as string;
      let domains: string[] = [];
      let journals: string[] = [];
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          domains = parsed.domains || [];
          journals = parsed.journals || [];
        } catch {
          /* ignore corrupt data */
        }
      }
      if (domainsEl) domainsEl.value = domains.join("\n");
      if (journalsEl) journalsEl.value = journals.join("\n");
    }

    function saveBlacklist() {
      const domains = (domainsEl?.value || "")
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const journals = (journalsEl?.value || "")
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      setPref("discovery.blacklist", JSON.stringify({ domains, journals }));
    }

    loadBlacklist();
    domainsEl?.addEventListener("input", saveBlacklist);
    journalsEl?.addEventListener("input", saveBlacklist);
  }

  // ── OpenDataLoader PDF Parser ──
  {
    const opendataloaderEnabled = doc.getElementById(
      `${PREFIX}-opendataloader-enabled`,
    ) as HTMLInputElement | null;
    if (opendataloaderEnabled) {
      opendataloaderEnabled.checked =
        (getPref("pdfParser.opendataloader.enabled") as boolean) ?? false;
      opendataloaderEnabled.addEventListener("change", () =>
        setPref("pdfParser.opendataloader.enabled", opendataloaderEnabled.checked),
      );
    }

    const opendataloaderTable = doc.getElementById(
      `${PREFIX}-opendataloader-table-enable`,
    ) as any;
    if (opendataloaderTable) {
      opendataloaderTable.value =
        (getPref("pdfParser.opendataloader.tableEnable") as string | null) ?? "default";
      opendataloaderTable.addEventListener("command", () =>
        setPref(
          "pdfParser.opendataloader.tableEnable",
          opendataloaderTable.value as string,
        ),
      );
    }

    const opendataloaderImages = doc.getElementById(
      `${PREFIX}-opendataloader-images`,
    ) as HTMLInputElement | null;
    if (opendataloaderImages) {
      opendataloaderImages.checked =
        (getPref("pdfParser.opendataloader.returnImages") as boolean) ?? false;
      opendataloaderImages.addEventListener("change", () =>
        setPref("pdfParser.opendataloader.returnImages", opendataloaderImages.checked),
      );
    }

    const opendataloaderTimeout = doc.getElementById(
      `${PREFIX}-opendataloader-timeout`,
    ) as HTMLInputElement | null;
    if (opendataloaderTimeout) {
      opendataloaderTimeout.value = String(
        (getPref("pdfParser.opendataloader.timeout") as number | null) ?? 300,
      );
      opendataloaderTimeout.addEventListener("input", () => {
        const n = Number(opendataloaderTimeout.value);
        setPref("pdfParser.opendataloader.timeout", isNaN(n) ? 300 : n);
      });
    }

    // OpenDataLoader PDF: Test connection
    const testBtn = doc.getElementById(`${PREFIX}-opendataloader-test-btn`);
    testBtn?.addEventListener("click", async () => {
      clearTestStatus(
        doc,
        `${PREFIX}-opendataloader-test-status`,
        `${PREFIX}-opendataloader-test-message`,
      );
      try {
        const { checkHealth } =
          await import("../../core/pdf/OpenDataLoaderPdfClient");
        const result = await checkHealth();
        if (result.healthy) {
          const ver = result.version ? ` (v${result.version})` : "";
          showConnectionResultGeneric(
            doc,
            `${PREFIX}-opendataloader-test-status`,
            `${PREFIX}-opendataloader-test-message`,
            true,
            getString("pref-opendataloader-pdf-connected", {
              args: { version: ver },
            }),
          );
        } else {
          // Inline the failure reason (previously a blocking alert). If it's a
          // missing Java runtime, point the user at the one-click install in
          // Hub settings or the manual download page.
          const raw = (result.error || "").toLowerCase();
          const isJava =
            raw.includes("java") || raw.includes("jvm");
          const msg = isJava
            ? getString("pref-opendataloader-pdf-java-missing")
            : result.error || getString("pref-opendataloader-pdf-unhealthy");
          showConnectionResultGeneric(
            doc,
            `${PREFIX}-opendataloader-test-status`,
            `${PREFIX}-opendataloader-test-message`,
            false,
            msg,
          );
        }
      } catch (e: any) {
        showConnectionResultGeneric(
          doc,
          `${PREFIX}-opendataloader-test-status`,
          `${PREFIX}-opendataloader-test-message`,
          false,
          (e as Error).message ||
            getString("pref-opendataloader-pdf-connect-failed"),
        );
      }
    });
  }
}
