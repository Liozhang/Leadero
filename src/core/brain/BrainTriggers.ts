/**
 * BrainTriggers - Trigger-based learning for the Academic Brain
 *
 * Monitors Zotero Notifier events (item-add, annotation-add, note-modify)
 * and triggers AI concept extraction when appropriate.
 *
 * Lazy design: only processes when a trigger fires, no continuous background loop.
 * Throttled via batchLimit preference to avoid excessive API calls.
 *
 * @module core/brain/BrainTriggers
 */

import { getPref, getPrefDynamic } from '../../utils/prefs';
import { getString } from '../../utils/locale';
import { toErrorMessage } from '../../utils/error';
import type { BrainSourceType, ExtractedConcept, ExtractedRelation } from '../../types/brain';

class BrainTriggers {
  private notifierID: string | null = null;
  private processingQueue: number[] = [];
  private isProcessing: boolean = false;
  private timers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  private cancelled: boolean = false;
  private extracting: boolean = false;

  /** Whether a UI-driven batch extraction is in progress. */
  get isExtracting(): boolean { return this.extracting; }
  /** Whether the automatic processing queue is active. */
  get isAutoProcessing(): boolean { return this.isProcessing; }

  // ─── Lifecycle ────────────────────────────────────────────────────

  /**
   * Register the Zotero Notifier observer.
   * Called once during plugin startup.
   */
  initialize(): void {
    if (this.notifierID) return;

    try {
      this.notifierID = Zotero.Notifier.registerObserver(
        {
          notify: async (
            event: string,
            type: string,
            ids: (string | number)[],
            extraData: { [key: string]: any },
          ) => {
            try {
              await this.handleNotify(event, type, ids, extraData);
            } catch (e) {
              Zotero.debug(`[Leadero] BrainTriggers notifier error: ${e}`);
            }
          },
        },
        ['item', 'item-tag'],
        'leadero-brain-triggers',
      );
    } catch (e) {
      Zotero.debug("[Leadero] BrainTriggers: notifier registration failed: " + e);
      // Zotero integration: notifier registration failure is non-fatal;
      // triggers simply won't fire until re-registered.
    }
  }

  /**
   * Unregister the notifier observer and cancel pending work.
   * Called during plugin shutdown.
   */
  destroy(): void {
    if (this.notifierID) {
      try {
        Zotero.Notifier.unregisterObserver(this.notifierID);
      } catch (e) {
        Zotero.debug("[Leadero] BrainTriggers: unregisterObserver failed: " + e);
        // Zotero integration: already unregistered or Zotero shutting down
      }
      this.notifierID = null;
    }

    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.processingQueue.length = 0;
    this.isProcessing = false;
  }

  // ─── Authorization ────────────────────────────────────────────────

  /** Brain requires both brain.enabled AND brain.tokenWarningAccepted.
   *  The prefs UI couples them, but we re-check tokenWarningAccepted here
   *  as a runtime backstop — if brain.enabled is flipped outside the UI
   *  (e.g. via about:config), an unacknowledged user must still not run
   *  token-consuming extraction. */
  private isBrainAuthorized(): boolean {
    return !!(getPref('brain.enabled') && getPref('brain.tokenWarningAccepted'));
  }

  // ─── Notifier Handler ─────────────────────────────────────────────

  private async handleNotify(
    event: string,
    type: string,
    ids: (string | number)[],
    _extraData: { [key: string]: any },
  ): Promise<void> {
    // Guard: brain must be enabled and not in manual-only mode
    if (!this.isBrainAuthorized()) return;
    if (getPref('brain.manualOnly')) return;

    const itemIDs = ids.map((id) =>
      typeof id === 'number' ? id : parseInt(id as string, 10),
    ).filter((id) => !isNaN(id));

    if (itemIDs.length === 0) return;

    // item-add: new papers
    if (type === 'item' && event === 'add') {
      if (getPref('brain.source.papers')) {
        for (const id of itemIDs) {
          const item = await Zotero.Items.getAsync(id);
          // Only process regular items (skip annotations, notes, attachments)
          if (item && !item.isAnnotation() && !item.isNote() && !item.isAttachment()) {
            this.scheduleProcessing(id, 'paper');
          }
        }
      }

      // item-add for annotations (same event, different source check)
      if (getPref('brain.source.annotations')) {
        for (const id of itemIDs) {
          const item = await Zotero.Items.getAsync(id);
          if (item && item.isAnnotation()) {
            // Process the parent paper, not the annotation itself
            const parentID = item.parentID;
            if (parentID) {
              this.scheduleProcessing(parentID, 'annotation');
            }
          }
        }
      }
    }

    // item-modify for notes
    if (type === 'item' && event === 'modify') {
      if (getPref('brain.source.notes')) {
        for (const id of itemIDs) {
          const item = await Zotero.Items.getAsync(id);
          if (item && item.isNote()) {
            this.scheduleProcessing(id, 'note');
          }
        }
      }
    }
  }

  // ─── Scheduling & Throttling ──────────────────────────────────────

  private scheduleProcessing(itemId: number, sourceType: BrainSourceType): void {
    const key = `brain-${sourceType}-${itemId}`;

    // Debounce: reset timer if already scheduled
    if (this.timers.has(key)) {
      clearTimeout(this.timers.get(key)!);
    }

    const timer = setTimeout(() => {
      this.timers.delete(key);
      this.processingQueue.push(itemId);
      this.processQueue();
    }, 3000); // 3-second debounce per item+source combination

    this.timers.set(key, timer);
  }

  private async processQueue(): Promise<void> {
    if (this.isProcessing || this.extracting) return;

    const batchLimit = getPref('brain.batchLimit') ?? 5;

    this.isProcessing = true;

    try {
      while (this.processingQueue.length > 0) {
        if (this.extracting) break; // yield to UI-driven extraction
        const batch = this.processingQueue.splice(0, batchLimit);

        // Process sequentially to respect rate limits
        for (const itemId of batch) {
          await this.processItem(itemId);
        }
      }
    } finally {
      this.isProcessing = false;
    }
  }

  // ─── Core Processing ──────────────────────────────────────────────

  /**
   * Process a single Zotero item for concept extraction.
   * Public API: can also be called manually from brain skill handlers.
   * Respects brain.enabled AND brain.manualOnly guards.
   */
  async processItem(itemId: number): Promise<void> {
    if (!this.isBrainAuthorized()) return;
    if (getPref('brain.manualOnly')) return;
    await this.processItemCore(itemId);
  }

  /**
   * Process a single Zotero item bypassing the manualOnly guard.
   * Used by Discovery/Research flows which are user-initiated.
   * Still requires brain.enabled.
   */
  async processItemAuto(itemId: number): Promise<void> {
    if (!this.isBrainAuthorized()) return;
    await this.processItemCore(itemId);
  }

  /**
   * Core extraction logic shared by processItem() and extractItems().
   * No guard checks — callers are responsible for gating.
   */
  private async processItemCore(itemId: number, force = false): Promise<{ concepts: number; success: boolean; failReason?: string; itemTitle?: string }> {
    let sourceType: string | null = null;
    try {
      const item = await Zotero.Items.getAsync(itemId);
      if (!item) {
        return { concepts: 0, success: false, failReason: getString('brain-fail-item-not-found'), itemTitle: `#${itemId}` };
      }

      const itemTitle = item.getDisplayTitle?.() || item.getField?.('title') || `#${itemId}`;

      sourceType = this.determineSourceType(item);
      if (!sourceType) {
        const typeLabel = item.isAttachment() ? getString('brain-fail-type-attachment') : ((item as any).itemType || getString('brain-fail-type-unknown'));
        return { concepts: 0, success: false, failReason: getString('brain-fail-not-paper', { args: { type: typeLabel } }), itemTitle };
      }

      const { default: brainStore } = await import('./AcademicBrainStore');
      if (!force && await brainStore.isProcessed(itemId, sourceType)) return { concepts: 0, success: true };

      if (this.isExcluded(item)) {
        return { concepts: 0, success: false, failReason: getString('brain-fail-excluded'), itemTitle };
      }

      const { default: conceptExtractor } = await import('./ConceptExtractor');

      let result: { concepts: ExtractedConcept[]; relations: ExtractedRelation[]; tokensUsed: number };

      switch (sourceType) {
        case 'paper':
          result = await conceptExtractor.extractFromPaper(itemId);
          break;
        case 'annotation':
          result = await conceptExtractor.extractFromPaper(itemId);
          break;
        case 'note':
          result = await conceptExtractor.extractFromNote(itemId);
          break;
        default:
          return { concepts: 0, success: false, failReason: getString('brain-fail-unknown-source', { args: { type: sourceType } }), itemTitle };
      }

      if (!result || (result.concepts.length === 0 && result.relations.length === 0)) {
        // Log as 'partial' (not 'success') so isProcessed won't skip on retry.
        // 'success' would permanently mark the item as done, preventing re-extraction.
        await brainStore.logProcessing(itemId, sourceType, 0, 0, result?.tokensUsed ?? 0, 'partial');
        const diag = (result as any)?._diagnostic;
        const userReason = diag ? this.translateDiagnostic(diag) : getString('brain-fail-no-concepts');
        return { concepts: 0, success: true, failReason: userReason, itemTitle };
      }

      const conceptIds: number[] = [];
      // Filter out user-excluded concept names
      const excludedConceptsRaw = getPrefDynamic('brain.excludedConcepts') as string || '';
      const excludedConcepts = excludedConceptsRaw.trim()
        ? new Set(excludedConceptsRaw.split('\n').map((s: string) => s.trim().toLowerCase()).filter(Boolean))
        : null;
      const filteredConcepts = excludedConcepts
        ? result.concepts.filter(c => !excludedConcepts.has(c.concept.toLowerCase()))
        : result.concepts;
      for (const concept of filteredConcepts) {
        const id = await brainStore.storeKnowledge({
          concept: concept.concept,
          description: concept.description,
          level: concept.level,
          knowledgeType: concept.type,
          domain: concept.domain || null,
          confidence: concept.confidence,
          keywords: concept.keywords,
          itemId,
        });
        if (id > 0) conceptIds.push(id);
      }

      let relationsStored = 0;
      if (result.relations.length > 0) {
        const { default: relationBuilder } = await import('./RelationBuilder');
        relationsStored = await relationBuilder.storeExtractedRelations(result.relations);
      }

      if (conceptIds.length >= 2 && getPref('brain.inferRelations')) {
        const { default: relationBuilder } = await import('./RelationBuilder');
        relationsStored += await relationBuilder.inferRelations(conceptIds);
      }

      await brainStore.logProcessing(
        itemId,
        sourceType,
        result.concepts.length,
        relationsStored,
        result.tokensUsed,
        'success',
      );

      // Paper Anatomy: fire-and-forget PaperAnalyzer after concept extraction.
      // Only for papers (not notes/annotations). Non-blocking — if it fails,
      // concept extraction still succeeded.
      if (sourceType === 'paper') {
        this.runPaperAnalyzer(itemId).catch((e) => {
          Zotero.debug(`[Leadero] BrainTriggers: PaperAnalyzer fire-and-forget failed for ${itemId}: ${e}`);
        });
      }

      return { concepts: result.concepts.length, success: true };
    } catch (e) {
      const errMsg = toErrorMessage(e);
      try {
        const { default: brainStore } = await import('./AcademicBrainStore');
        await brainStore.logProcessing(
          itemId,
          (sourceType as any) || 'paper',
          0,
          0,
          0,
          'failed',
          errMsg,
        );
      } catch (e) {
        Zotero.debug("[Leadero] BrainTriggers: logProcessing(" + itemId + ") failed: " + e);
        /* logging failed */
      }
      return { concepts: 0, success: false, failReason: getString('brain-fail-exception', { args: { error: errMsg } }) };
    }
  }

  /**
   * Paper Anatomy: Run PaperAnalyzer on an item (fire-and-forget).
   * Called after successful concept extraction. Non-blocking.
   */
  private async runPaperAnalyzer(itemId: number): Promise<void> {
    try {
      const { default: paperAnalyzer } = await import('./PaperAnalyzer');
      const result = await paperAnalyzer.extractFromPaper(itemId);
      Zotero.debug(
        `[Leadero] BrainTriggers: PaperAnalyzer completed for ${itemId}: ${result.arguments} args, ${result.signals} signals, PMR=${result.pmrStored}`,
      );
    } catch (e) {
      Zotero.debug("[Leadero] BrainTriggers.runPaperAnalyzer(" + itemId + ") failed: " + e);
      // Non-blocking — concept extraction already succeeded
    }
  }

  // ─── Batch Extraction (UI-driven) ────────────────────────────────

  /**
   * Extract concepts from multiple items. Called from Brain Dashboard UI.
   * Only checks brain.enabled (bypasses manualOnly — user explicitly requested).
   */
  async extractItems(
    itemIds: number[],
    options?: {
      skipProcessed?: boolean;
      force?: boolean;
      onProgress?: (done: number, total: number) => void;
    },
  ): Promise<{ processed: number; failed: number; newConcepts: number; partial?: number; failReasons?: string[] }> {
    if (!this.isBrainAuthorized()) {
      throw new Error('brain.notEnabled');
    }

    // Prevent concurrent batch extraction (e.g. multiple collections selected)
    if (this.extracting) {
      throw new Error('brain.alreadyExtracting');
    }

    // Prevent conflict with automatic queue processing
    if (this.isProcessing) {
      throw new Error('brain.queueBusy');
    }

    this.cancelled = false;
    this.extracting = true;

    // Pre-check: ensure AI provider is available for extraction
    try {
      const { default: modelRouter } = await import('../ai/ModelRouter');
      const provider = modelRouter.resolve('agent.agent');
      if (!provider) {
        this.extracting = false;
        throw new Error('brain.noAgentModel');
      }
    } catch (e: any) {
      this.extracting = false;
      throw e instanceof Error ? e : new Error(String(e ?? 'Unknown error'));
    }

    const _total = itemIds.length;
    let done = 0;
    let processed = 0;
    let failed = 0;
    let newConcepts = 0;
    let partial = 0;
    const failReasons: string[] = [];

    try {
      // Clean up stale processing_log entries: items marked 'success' with 0 concepts
      // extracted are from previous failed/empty runs and should not block re-extraction.
      try {
        const { default: brainStore } = await import('./AcademicBrainStore');
        await brainStore.cleanupEmptyProcessingLogs(itemIds);
      } catch (e) {
      // Zotero integration: best-effort stale log cleanup
      Zotero.debug("[Leadero] BrainTriggers: cleanupEmptyProcessingLogs failed: " + e);
    }

      // Optionally filter out already-processed items
      let candidateIds = itemIds;
      if (options?.skipProcessed) {
        const { default: brainStore } = await import('./AcademicBrainStore');
        const processedSet = await brainStore.getProcessedItemIds(itemIds);
        candidateIds = itemIds.filter(id => !processedSet.has(id));
      }

      // Send initial progress so UI shows correct total immediately
      options?.onProgress?.(0, candidateIds.length);

      for (const itemId of candidateIds) {
        if (this.cancelled) break;

        const result = await this.processItemCore(itemId, options?.force);
        done++;

        if (result.success) {
          if (result.concepts > 0) {
            processed++;
            newConcepts += result.concepts;
          } else {
            partial++;
            if (result.failReason) failReasons.push(`"${result.itemTitle || `#${itemId}`}" — ${result.failReason}`);
          }
        } else {
          failed++;
          if (result.failReason) failReasons.push(`"${result.itemTitle || `#${itemId}`}" — ${result.failReason}`);
        }

        options?.onProgress?.(done, candidateIds.length);
      }
    } finally {
      this.extracting = false;
    }

    return { processed, failed, newConcepts, partial, failReasons: failReasons.slice(0, 10) };
  }

  /**
   * Cancel an ongoing batch extraction.
   */
  cancelExtraction(): boolean {
    if (!this.extracting) return false;
    this.cancelled = true;
    return true;
  }

  // ─── Helpers ───────────────────────────────────────────────────────

  private determineSourceType(item: Zotero.Item): BrainSourceType | null {
    if (item.isAnnotation()) return 'annotation';
    if (item.isNote()) return 'note';
    // Regular items (papers) — skip attachments
    if (item.isAttachment()) return null;
    return 'paper';
  }

  /**
   * Translate internal diagnostic strings into user-friendly messages.
   */
  private translateDiagnostic(diag: string): string {
    const parts: string[] = [];
    if (diag.includes('No PDF attachment found')) parts.push(getString('brain-diag-no-pdf'));
    if (diag.includes('metadata:fail')) parts.push(getString('brain-diag-metadata-fail'));
    if (diag.includes('pdf:fail')) parts.push(getString('brain-diag-pdf-fail'));
    if (diag.includes('annotations:fail')) parts.push(getString('brain-diag-annotations-fail'));
    if (diag.includes('notes:fail')) parts.push(getString('brain-diag-notes-fail'));
    if (diag.includes('attachments:fail')) parts.push(getString('brain-diag-attachments-fail'));
    if (diag.includes('no agent model')) parts.push(getString('brain-diag-no-agent'));
    if (diag.includes('AI returned empty')) parts.push(getString('brain-diag-ai-empty'));
    if (diag.includes('AI call failed')) parts.push(getString('brain-diag-ai-failed'));
    if (diag.includes('AI responded but 0 concepts')) parts.push(getString('brain-diag-ai-no-parse'));
    if (diag.includes('no content')) {
      if (parts.length === 0) parts.push(getString('brain-diag-no-content'));
    }
    return parts.length > 0
      ? getString('brain-diag-prefix', { args: { reasons: parts.join(getString('brain-diag-separator')) } })
      : diag;
  }

  /**
   * Check if an item should be excluded based on collection or tag preferences.
   */
  private isExcluded(item: Zotero.Item): boolean {
    try {
      // Check excluded collections
      const excludedCollectionsRaw = getPrefDynamic('brain.excludedCollections') as string || '';
      if (excludedCollectionsRaw.trim()) {
        const excludedCollections = excludedCollectionsRaw
          .split('\n')
          .map((s: string) => s.trim())
          .filter(Boolean);

        if (excludedCollections.length > 0) {
          const itemCollections = (item as any).getCollections?.() as number[] || [];
          for (const colID of itemCollections) {
            const col = Zotero.Collections.get(colID);
            if (col && excludedCollections.includes(col.name)) {
              return true;
            }
          }
        }
      }

      // Check excluded tags
      const excludedTagsRaw = getPrefDynamic('brain.excludedTags') as string || '';
      if (excludedTagsRaw.trim()) {
        const excludedTags = excludedTagsRaw
          .split('\n')
          .map((s: string) => s.trim().toLowerCase())
          .filter(Boolean);

        if (excludedTags.length > 0) {
          const tags: Array<{ tag: string }> = (item as any).getTags?.() || [];
          for (const tag of tags) {
            if (excludedTags.includes(tag.tag.toLowerCase())) {
              return true;
            }
          }
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] BrainTriggers: tag exclusion check failed (fail-open): " + e);
      // If exclusion check fails, don't exclude (fail-open)
    }

    return false;
  }
}

export default new BrainTriggers();
