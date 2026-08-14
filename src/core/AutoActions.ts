/**
 * AutoActions — LLM-free automatic actions triggered by Zotero events.
 *
 * Parallel to AutoAnalyzer but performs NO LLM calls.
 * All operations use Zotero API or external APIs directly.
 *
 * Four auto-actions:
 * 1. Auto retraction check on new item with DOI → add "retracted" tag
 * 2. Auto annotation tag sync on new annotation → sync tags to parent
 * 3. Auto duplicate check on new item → read-only detection via Zotero.debug
 * 4. Auto citation resolve on new item → local PDF reference extraction
 *    (regex + DOI/title matching, local ODL backend only — never falls back
 *    to remote MinerU and never touches the LLM agent; default ON, plus a
 *    bounded per-session backfill for pre-existing items)
 */

import RetractionAdapter from "./zotero/retractionAdapter";
import DuplicateAdapter from "./zotero/duplicateAdapter";
import { executeTool } from "./tool/builtin/registry";
import { PdfParseError } from "./pdf/PdfParseError";
import { getPref } from "../utils/prefs";
import { toErrorMessage } from "../utils/error";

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

  // Serial execution queue for citation resolves. ODL parsing spawns a
  // heavyweight Java process per item; without serialization, a batch import
  // (N timers firing ~simultaneously after the debounce delay) would launch
  // N parallel ODL runs. New-item resolves and backfill share this chain.
  private citationChain: Promise<void> = Promise.resolve();

  // Circuit breaker: consecutive PdfParseError count. When the local ODL
  // infra is unavailable (e.g. java-missing) every queued item fails
  // identically — trip after 3 and skip the rest of the queue this session.
  private consecutiveInfraFailures = 0;
  private citationInfraTripped = false;

  // Failure tracking: per-action consecutive failure counts + last-log timestamps.
  // Auto-actions must never crash the plugin, but silent failures are still
  // observable when they persist. We log on the first failure and every 10th
  // consecutive failure, plus at most once per hour.
  private failureCounts = new Map<string, number>();
  private lastFailureLog = new Map<string, number>();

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

  /** PDF attachment arrived after its parent item (e.g. connector download).
   *  The parent's initial resolve may have run before the PDF existed and
   *  silently given up — re-schedule it (timer reset gives free dedup). */
  onPdfAttachmentAdded(parentID: number): void {
    if (this.config.citationResolveOnNew) {
      this.scheduleCitationResolve(parentID);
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
      this.enqueueCitationResolve(itemID);
    }, this.config.delay));
  }

  /** Append a citation resolve to the serial chain (see citationChain). */
  private enqueueCitationResolve(itemID: number): void {
    this.citationChain = this.citationChain
      .then(() => this.executeCitationResolve(itemID))
      .catch(() => {
        // executeCitationResolve handles its own failures via recordFailure;
        // this catch only keeps the chain alive for the next item.
      });
  }

  // ---- Execution Helpers ----

  /** Record a failure for an auto-action type and log when the threshold is hit. */
  private recordFailure(actionKey: string, error: unknown): void {
    const count = (this.failureCounts.get(actionKey) || 0) + 1;
    this.failureCounts.set(actionKey, count);

    const now = Date.now();
    const lastLog = this.lastFailureLog.get(actionKey) || 0;
    // Log on first failure, every 10th consecutive failure, or at most once per hour.
    if (count === 1 || count >= 10 || now - lastLog >= 3600_000) {
      Zotero.debug(
        `[Leadero AutoActions] ${actionKey}: ${count} failure(s) (last: ${toErrorMessage(error)})`
      );
      this.lastFailureLog.set(actionKey, now);
    }
  }

  /** Reset failure counters when an action succeeds (called before the try block). */
  private clearFailureCount(actionKey: string): void {
    const prev = this.failureCounts.get(actionKey);
    if (prev) this.failureCounts.delete(actionKey);
    // Also clear stale log timestamp so the next failure series logs from count=1 again.
    this.lastFailureLog.delete(actionKey);
  }

  private async executeRetractionCheck(itemID: number): Promise<void> {
    this.pendingRetractions.delete(itemID);
    this.timers.delete(`retraction-${itemID}`);
    this.clearFailureCount("retraction-check");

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
    } catch (e) {
      this.recordFailure("retraction-check", e);
    }
  }

  private async executeAnnotationSync(parentID: number): Promise<void> {
    this.pendingSyncs.delete(parentID);
    this.timers.delete(`ann-sync-${parentID}`);
    this.clearFailureCount("annotation-sync");

    try {
      await executeTool.syncAnnotationTagsToParent({
        itemIds: [parentID],
        mode: "add",
      });
    } catch (e) {
      this.recordFailure("annotation-sync", e);
    }
  }

  private async executeDuplicateCheck(itemID: number): Promise<void> {
    this.pendingDupChecks.delete(itemID);
    this.timers.delete(`dup-check-${itemID}`);
    this.clearFailureCount("duplicate-check");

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
    } catch (e) {
      this.recordFailure("duplicate-check", e);
    }
  }

  private async executeCitationResolve(itemID: number): Promise<void> {
    this.pendingCitationResolves.delete(itemID);
    this.timers.delete(`citation-resolve-${itemID}`);
    this.clearFailureCount("citation-resolve");

    // Circuit breaker tripped earlier this session — infra is down, skip.
    if (this.citationInfraTripped) return;

    try {
      const item = await Zotero.Items.getAsync(itemID);
      if (!item || item.isNote() || item.isAttachment() || item.isAnnotation()) return;

      // Only process items that have a PDF attachment
      const attachmentIDs = item.getAttachments(false).filter((a: any) => a.contentType === "application/pdf");
      if (attachmentIDs.length === 0) return;

      // localOnly: the auto chain must stay local — ODL (Java) with NO
      // cross-backend fallback to MinerU (remote VLM service) and no LLM.
      const { default: resolver } = await import("./citation/CitationResolver");
      const result = await resolver.resolveFromPDF(itemID, false, { localOnly: true });

      // Record the attempt so backfill can skip this item on future sessions.
      // A non-throwing return means the PDF was actually parsed (even when it
      // yielded zero references) — infra failures throw PdfParseError and
      // skip this mark, so they are retried next session.
      const { default: pendingRefStore } = await import("./citation/PendingRefStore");
      await pendingRefStore.markAttempted(itemID, result.totalReferences);
      this.consecutiveInfraFailures = 0;

      if (result.resolvedLocal > 0 || result.storedPending > 0) {
        const title = item.getField("title") || `Item ${itemID}`;
        Zotero.debug(
          `AutoActions: citation resolve for "${title}" — resolved: ${result.resolvedLocal}, pending: ${result.storedPending}`
        );
      }
    } catch (e) {
      this.recordFailure("citation-resolve", e);
      if (e instanceof PdfParseError) {
        this.consecutiveInfraFailures++;
        if (
          this.consecutiveInfraFailures >= 3 &&
          !this.citationInfraTripped
        ) {
          this.citationInfraTripped = true;
          Zotero.debug(
            `[Leadero AutoActions] citation resolve: local PDF infra unavailable (${toErrorMessage(e)}) — skipping remaining queue this session`
          );
        }
      }
    }
  }

  // ---- Citation Backfill ----

  /**
   * Enqueue a bounded backfill of pre-existing items that have a PDF but were
   * never citation-parsed (they predate the auto-resolve being enabled).
   *
   * Idempotency: items are skipped when they already have a parse-attempt
   * marker or pending refs (both written by resolveFromPDF). Items whose
   * references all matched locally (relations, no pending) are cheaply
   * rejected at execution time by resolveFromPDF's own guard.
   *
   * Converges across sessions: at most `limit` items per startup, most
   * recently added first. Runs on the shared serial queue.
   */
  async runCitationBackfill(limit = 50): Promise<void> {
    if (!this.config.citationResolveOnNew) return;

    try {
      const { default: pendingRefStore } = await import("./citation/PendingRefStore");
      const [attempted, pendingSources] = await Promise.all([
        pendingRefStore.getAttemptedIds(),
        pendingRefStore.getSourceItemIds(),
      ]);
      const skip = new Set<number>([...attempted, ...pendingSources]);

      // PDF parents, newest first. LIMIT is padded by |skip| so filtering
      // in JS still yields up to `limit` candidates.
      const rows = await Zotero.DB.queryAsync(
        `SELECT DISTINCT ia.parentItemID AS itemID
         FROM itemAttachments ia
         JOIN items i ON i.itemID = ia.parentItemID
         WHERE ia.contentType = 'application/pdf' AND ia.parentItemID IS NOT NULL
         ORDER BY i.dateAdded DESC
         LIMIT ?`,
        [limit + skip.size],
      );

      let enqueued = 0;
      for (const row of rows as any[]) {
        const itemID = row.itemID as number;
        if (skip.has(itemID)) continue;
        if (enqueued >= limit) break;
        this.enqueueCitationResolve(itemID);
        enqueued++;
      }

      if (enqueued > 0) {
        Zotero.debug(
          `[Leadero AutoActions] citation backfill: enqueued ${enqueued} item(s) (skipped ${skip.size} already parsed)`
        );
      }
    } catch (e) {
      Zotero.debug(
        "[Leadero AutoActions] citation backfill query error: " + toErrorMessage(e)
      );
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
