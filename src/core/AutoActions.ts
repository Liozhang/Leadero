/**
 * AutoActions — LLM-free automatic actions triggered by Zotero events.
 *
 * Parallel to AutoAnalyzer but performs NO LLM calls.
 * All operations use Zotero API or external APIs directly.
 *
 * Three auto-actions (all default OFF):
 * 1. Auto retraction check on new item with DOI → add "retracted" tag
 * 2. Auto annotation tag sync on new annotation → sync tags to parent
 * 3. Auto duplicate check on new item → read-only detection via Zotero.debug
 */

import RetractionAdapter from "./zotero/retractionAdapter";
import DuplicateAdapter from "./zotero/duplicateAdapter";
import { executeTool } from "./tool/builtin/registry";
import { getPref } from "../utils/prefs";

interface AutoActionsConfig {
  retractionCheckOnNew: boolean;
  annotationTagSync: boolean;
  duplicateCheckOnNew: boolean;
  citationResolveOnNew: boolean;
  delay: number;
  retractionTagName: string;
}

class AutoActions {
  private config: AutoActionsConfig = {
    retractionCheckOnNew: false,
    annotationTagSync: false,
    duplicateCheckOnNew: false,
    citationResolveOnNew: false,
    delay: 3000,
    retractionTagName: "retracted",
  };

  private timers: Map<string, number> = new Map();
  private pendingRetractions: Set<number> = new Set();
  private pendingSyncs: Set<number> = new Set();
  private pendingDupChecks: Set<number> = new Set();
  private pendingCitationResolves: Set<number> = new Set();

  // ---- Lifecycle ----

  updateConfig(config: Partial<AutoActionsConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /** Re-read all auto-action prefs and apply. Used at startup (servicesInit)
   *  and when the user toggles Automation settings, so changes apply live. */
  reloadFromPrefs(): void {
    this.updateConfig({
      retractionCheckOnNew: getPref("autoActions.retractionCheck") ?? false,
      annotationTagSync: getPref("autoActions.annotationTagSync") ?? false,
      duplicateCheckOnNew: getPref("autoActions.duplicateCheck") ?? false,
      citationResolveOnNew: getPref("autoActions.citationResolve") ?? false,
      delay: getPref("autoActions.delay") ?? 3000,
      retractionTagName: getPref("autoActions.retractionTagName") ?? "retracted",
    });
  }

  cancelAll(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.pendingRetractions.clear();
    this.pendingSyncs.clear();
    this.pendingDupChecks.clear();
    this.pendingCitationResolves.clear();
  }

  // ---- Notifier Callbacks ----

  async onItemAdded(itemIDs: number[]): Promise<void> {
    for (const id of itemIDs) {
      if (this.config.retractionCheckOnNew) {
        this.scheduleRetractionCheck(id);
      }
      if (this.config.duplicateCheckOnNew) {
        this.scheduleDuplicateCheck(id);
      }
      if (this.config.citationResolveOnNew) {
        this.scheduleCitationResolve(id);
      }
    }
  }

  async onAnnotationAdded(parentID: number): Promise<void> {
    if (this.config.annotationTagSync) {
      this.scheduleAnnotationSync(parentID);
    }
  }

  // ---- Scheduling (debounce + dedup) ----

  private scheduleRetractionCheck(itemID: number): void {
    const key = `retraction-${itemID}`;
    if (this.timers.has(key)) {
      clearTimeout(this.timers.get(key)!);
    }
    this.pendingRetractions.add(itemID);
    this.timers.set(key, (globalThis as any).setTimeout(() => {
      void this.executeRetractionCheck(itemID);
    }, this.config.delay));
  }

  private scheduleAnnotationSync(parentID: number): void {
    const key = `ann-sync-${parentID}`;
    if (this.timers.has(key)) {
      clearTimeout(this.timers.get(key)!);
    }
    this.pendingSyncs.add(parentID);
    this.timers.set(key, (globalThis as any).setTimeout(() => {
      void this.executeAnnotationSync(parentID);
    }, this.config.delay));
  }

  private scheduleDuplicateCheck(itemID: number): void {
    const key = `dup-check-${itemID}`;
    if (this.timers.has(key)) {
      clearTimeout(this.timers.get(key)!);
    }
    this.pendingDupChecks.add(itemID);
    this.timers.set(key, (globalThis as any).setTimeout(() => {
      void this.executeDuplicateCheck(itemID);
    }, this.config.delay));
  }

  private scheduleCitationResolve(itemID: number): void {
    const key = `citation-resolve-${itemID}`;
    if (this.timers.has(key)) {
      clearTimeout(this.timers.get(key)!);
    }
    this.pendingCitationResolves.add(itemID);
    // Citation resolve needs time for PDF attachment to be available
    this.timers.set(key, (globalThis as any).setTimeout(() => {
      void this.executeCitationResolve(itemID);
    }, this.config.delay));
  }

  // ---- Execution ----

  private async executeRetractionCheck(itemID: number): Promise<void> {
    this.pendingRetractions.delete(itemID);
    this.timers.delete(`retraction-${itemID}`);

    try {
      const item = await Zotero.Items.getAsync(itemID);
      if (!item || item.isNote() || item.isAttachment() || item.isAnnotation()) return;

      const doi = item.getField("DOI");
      if (!doi) return;

      const status = await RetractionAdapter.checkItem(itemID);

      if (status.isRetracted) {
        const tagName = this.config.retractionTagName;
        if (!item.hasTag(tagName)) {
          item.addTag(tagName);
          await item.saveTx();
        }
        const title = item.getField("title") || `Item ${itemID}`;
        Zotero.debug(
          `AutoActions: "${title}" (DOI: ${doi}) is RETRACTED — ${status.reason || "unknown reason"}`
        );
      }
    } catch {
      // Silent fail — auto-actions must never crash the plugin
    }
  }

  private async executeAnnotationSync(parentID: number): Promise<void> {
    this.pendingSyncs.delete(parentID);
    this.timers.delete(`ann-sync-${parentID}`);

    try {
      await executeTool.syncAnnotationTagsToParent({
        itemIds: [parentID],
        mode: "add",
      });
    } catch {
      // Silent fail
    }
  }

  private async executeDuplicateCheck(itemID: number): Promise<void> {
    this.pendingDupChecks.delete(itemID);
    this.timers.delete(`dup-check-${itemID}`);

    try {
      const item = await Zotero.Items.getAsync(itemID);
      if (!item || item.isNote() || item.isAttachment() || item.isAnnotation()) return;

      const dupSet = await DuplicateAdapter.getDuplicatesForItem(itemID);
      if (dupSet && dupSet.items.length >= 2) {
        const title = item.getField("title") || `Item ${itemID}`;
        const others = dupSet.items
          .filter((i) => i.id !== itemID)
          .map((i) => `"${i.title}" [${i.id}]`)
          .join(", ");
        Zotero.debug(`AutoActions: possible duplicate for "${title}" — similar: ${others}`);
      }
    } catch {
      // Silent fail
    }
  }

  private async executeCitationResolve(itemID: number): Promise<void> {
    this.pendingCitationResolves.delete(itemID);
    this.timers.delete(`citation-resolve-${itemID}`);

    try {
      const item = await Zotero.Items.getAsync(itemID);
      if (!item || item.isNote() || item.isAttachment() || item.isAnnotation()) return;

      // Only process items that have a PDF attachment
      const attachmentIDs = item.getAttachments(false).filter((a: any) => a.contentType === "application/pdf");
      if (attachmentIDs.length === 0) return;

      const { default: resolver } = await import("./citation/CitationResolver");
      const result = await resolver.resolveFromPDF(itemID, false);

      if (result.resolvedLocal > 0 || result.storedPending > 0) {
        const title = item.getField("title") || `Item ${itemID}`;
        Zotero.debug(
          `AutoActions: citation resolve for "${title}" — resolved: ${result.resolvedLocal}, pending: ${result.storedPending}`
        );
      }
    } catch {
      // Silent fail — auto-actions must never crash the plugin
    }
  }

  // ---- Query (for diagnostics) ----

  getPending(): { retractions: number; syncs: number; dupChecks: number; citationResolves: number } {
    return {
      retractions: this.pendingRetractions.size,
      syncs: this.pendingSyncs.size,
      dupChecks: this.pendingDupChecks.size,
      citationResolves: this.pendingCitationResolves.size,
    };
  }
}

export default new AutoActions();
