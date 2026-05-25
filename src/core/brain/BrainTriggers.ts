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
import type { BrainSourceType, ExtractedConcept, ExtractedRelation } from '../../types/brain';

class BrainTriggers {
  private notifierID: string | null = null;
  private processingQueue: number[] = [];
  private isProcessing: boolean = false;
  private timers: Map<string, ReturnType<typeof setTimeout>> = new Map();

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
            await this.handleNotify(event, type, ids, extraData);
          },
        },
        ['item', 'item-tag'],
        'leadero-brain-triggers',
      );
    } catch {
      // Registration failure is non-fatal; triggers simply won't fire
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
      } catch {
        // Already unregistered or Zotero shutting down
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

  // ─── Notifier Handler ─────────────────────────────────────────────

  private async handleNotify(
    event: string,
    type: string,
    ids: (string | number)[],
    _extraData: { [key: string]: any },
  ): Promise<void> {
    // Guard: brain must be enabled and not in manual-only mode
    if (!getPref('brain.enabled')) return;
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
    if (this.isProcessing) return;

    const batchLimit = getPref('brain.batchLimit') || 5;

    this.isProcessing = true;

    try {
      while (this.processingQueue.length > 0) {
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
   */
  async processItem(itemId: number): Promise<void> {
    // Guard: brain must be enabled and not in manual-only mode
    if (!getPref('brain.enabled')) return;
    if (getPref('brain.manualOnly')) return;

    try {
      const item = await Zotero.Items.getAsync(itemId);
      if (!item) return;

      // Determine source type
      const sourceType = this.determineSourceType(item);
      if (!sourceType) return; // Unsupported item type

      // Skip if already successfully processed
      const { default: brainStore } = await import('./AcademicBrainStore');
      if (await brainStore.isProcessed(itemId, sourceType)) return;

      // Skip if item belongs to an excluded collection or has an excluded tag
      if (this.isExcluded(item)) return;

      // Dynamic import for heavy modules
      const { default: conceptExtractor } = await import('./ConceptExtractor');

      // Extract concepts based on source type
      let result: { concepts: ExtractedConcept[]; relations: ExtractedRelation[]; tokensUsed: number };

      switch (sourceType) {
        case 'paper':
          result = await conceptExtractor.extractFromPaper(itemId);
          break;
        case 'annotation': {
          // For annotation triggers on the parent item, re-extract from paper
          result = await conceptExtractor.extractFromPaper(itemId);
          break;
        }
        case 'note':
          result = await conceptExtractor.extractFromNote(itemId);
          break;
        default:
          return;
      }

      if (!result || (result.concepts.length === 0 && result.relations.length === 0)) {
        // Log empty extraction as success to avoid reprocessing
        await brainStore.logProcessing(itemId, sourceType, 0, 0, result?.tokensUsed ?? 0, 'success');
        return;
      }

      // Store extracted concepts and collect their IDs
      const conceptIds: number[] = [];
      for (const concept of result.concepts) {
        const id = await brainStore.storeKnowledge({
          concept: concept.concept,
          description: concept.description,
          level: concept.level,
          domain: concept.domain || null,
          confidence: concept.confidence,
          keywords: concept.keywords,
        });
        if (id > 0) conceptIds.push(id);
      }

      // Store direct relations from extraction
      let relationsStored = 0;
      if (result.relations.length > 0) {
        const { default: relationBuilder } = await import('./RelationBuilder');
        relationsStored = await relationBuilder.storeExtractedRelations(result.relations);
      }

      // Infer additional relations between newly stored concepts
      if (conceptIds.length >= 2) {
        const { default: relationBuilder } = await import('./RelationBuilder');
        relationsStored += await relationBuilder.inferRelations(conceptIds);
      }

      // Log successful processing
      await brainStore.logProcessing(
        itemId,
        sourceType,
        result.concepts.length,
        relationsStored,
        result.tokensUsed,
        'success',
      );
    } catch (e) {
      // Log failure to prevent infinite retry on persistent errors
      try {
        const { default: brainStore } = await import('./AcademicBrainStore');
        await brainStore.logProcessing(
          itemId,
          'paper', // best-effort source type for error logging
          0,
          0,
          0,
          'failed',
          e instanceof Error ? e.message : String(e),
        );
      } catch {
        // Even logging failed — nothing more we can do
      }
    }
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
    } catch {
      // If exclusion check fails, don't exclude (fail-open)
    }

    return false;
  }
}

export default new BrainTriggers();
