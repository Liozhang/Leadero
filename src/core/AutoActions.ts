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
import { executeSkill } from "./skill/builtin/registry";

interface AutoActionsConfig {
  retractionCheckOnNew: boolean;
  annotationTagSync: boolean;
  duplicateCheckOnNew: boolean;
  delay: number;
  retractionTagName: string;
}

class AutoActions {
  private config: AutoActionsConfig = {
    retractionCheckOnNew: false,
    annotationTagSync: false,
    duplicateCheckOnNew: false,
    delay: 3000,
    retractionTagName: "retracted",
  };

  private timers: Map<string, number> = new Map();
  private pendingRetractions: Set<number> = new Set();
  private pendingSyncs: Set<number> = new Set();
  private pendingDupChecks: Set<number> = new Set();

  // ---- Lifecycle ----

  updateConfig(config: Partial<AutoActionsConfig>): void {
    this.config = { ...this.config, ...config };
  }

  cancelAll(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.pendingRetractions.clear();
    this.pendingSyncs.clear();
    this.pendingDupChecks.clear();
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
      await executeSkill.syncAnnotationTagsToParent({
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

  // ---- Query (for diagnostics) ----

  getPending(): { retractions: number; syncs: number; dupChecks: number } {
    return {
      retractions: this.pendingRetractions.size,
      syncs: this.pendingSyncs.size,
      dupChecks: this.pendingDupChecks.size,
    };
  }
}

export default new AutoActions();
