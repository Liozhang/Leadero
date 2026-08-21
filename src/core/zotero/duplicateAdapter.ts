/**
 * DuplicateAdapter - Adapter for Zotero.Duplicates module
 *
 * Uses Zotero's official duplicate detection and merging patterns.
 *
 * Key API differences from what you might expect:
 * - `new Zotero.Duplicates(libraryID)` — constructor takes libraryID
 * - `getSearchObject()` returns Zotero.Search with all duplicate item IDs (no set grouping)
 * - `getSetItemsByItemID(itemID)` — SYNCHRONOUS, returns all items in the same set
 * - No `getItemSetID()` method exists
 *
 * Merge follows Zotero's official mergeItems.mjs pattern:
 * - Single executeTransaction for all operations
 * - Uses `save()` not `saveTx()` inside transaction
 * - Uses `item.addToCollection(collectionID)` for collection membership
 * - Uses `otherItem.deleted = true` (trash), not `eraseTx()` (permanent delete)
 * - Migrates notes, tags, collections, and relations
 *
 * @module core/zotero/duplicateAdapter
 */

import type { DuplicateSet, DuplicateItem, MergeResult } from "../../types/duplicates";

 
type AnyZotero = any;

const Zotero = (globalThis as any).Zotero;

class DuplicateAdapterClass {
  private initPromise: Promise<void> | null = null;
  private initialized = false;

  async init(): Promise<void> {
    if (this.initialized) return;

    if (!(Zotero as AnyZotero).Duplicates) {
      throw new Error("Zotero.Duplicates module not available");
    }

    this.initialized = true;
  }

  private async ensureReady(): Promise<void> {
    if (!this.initialized) {
      await this.init();
    }
  }

  /**
   * Find potential duplicate items in a library.
   *
   * Uses Zotero's official duplicate detection:
   * 1. new Zotero.Duplicates(libraryID)
   * 2. getSearchObject() — populates internal sets via _findDuplicates()
   * 3. search.search() — returns all duplicate item IDs
   * 4. getSetItemsByItemID(itemID) — SYNCHRONOUS, groups by set
   */
  async findDuplicates(libraryID = 0, limit = 50): Promise<DuplicateSet[]> {
    await this.ensureReady();

    try {
      const duplicates = new (Zotero as AnyZotero).Duplicates(libraryID);
      const search = await duplicates.getSearchObject();
      const allDuplicateIds = await search.search();

      // Group by duplicate set using getSetItemsByItemID (synchronous!)
      const processedSets = new Set<string>();
      const sets: DuplicateSet[] = [];
      let setCounter = 0;

      for (const itemId of allDuplicateIds) {
        const setIds = duplicates.getSetItemsByItemID(itemId);
        const setKey = setIds.slice().sort().join(",");

        if (processedSets.has(setKey)) continue;
        processedSets.add(setKey);

        // Fetch full items for this set
        const items = await (Zotero as AnyZotero).Items.get(setIds);
        const validItems = items.filter(Boolean) as Zotero.Item[];

        if (validItems.length >= 2) {
          const serializedItems = await Promise.all(
            validItems.map(item => this.serializeItem(item))
          );
          sets.push({
            setID: setCounter++,
            items: serializedItems,
            similarity: this.estimateSimilarity(validItems),
          });
        }

        if (sets.length >= limit) break;
      }

      return sets;
    } catch (err: any) {
      Zotero.debug(`DuplicateAdapter.findDuplicates error: ${err.message}`);
      return [];
    }
  }

  /**
   * Get duplicate set containing a specific item.
   */
  async getDuplicatesForItem(itemID: number): Promise<DuplicateSet | null> {
    await this.ensureReady();

    try {
      const duplicates = new (Zotero as AnyZotero).Duplicates(0);
      // getSetItemsByItemID is synchronous, but we need _findDuplicates() to run first
      // getSearchObject() triggers _findDuplicates() internally
      await duplicates.getSearchObject();

      const setIds = duplicates.getSetItemsByItemID(itemID);
      if (setIds.length < 2) return null;

      const items = await (Zotero as AnyZotero).Items.get(setIds);
      const validItems = items.filter(Boolean) as Zotero.Item[];

      const serializedItems = await Promise.all(
        validItems.map(item => this.serializeItem(item))
      );

      return {
        setID: 0,
        items: serializedItems,
        similarity: this.estimateSimilarity(validItems),
      };
    } catch (err: any) {
      Zotero.debug(`DuplicateAdapter.getDuplicatesForItem error: ${err.message}`);
      return null;
    }
  }

  /**
   * Get the display name of an attachment for conflict detection.
   * Tries file path first, falls back to title field.
   */
  private getAttachmentName(attachment: Zotero.Item): string {
    try {
      const filePath = attachment.getFilePath?.();
      if (filePath) {
        return (PathUtils as any).filename(filePath) || attachment.getField("title") || "";
      }
    } catch (e) {
      Zotero.debug("[Leadero] src\core\zotero\duplicateAdapter: " + e);
      // linked attachment may not have local file path
    }
    return attachment.getField("title") || "";
  }

  /**
   * Build a set of attachment names for a given parent item.
   */
  private async getAttachmentNameSet(parentItemID: number): Promise<Set<string>> {
    const existingAttachments = await (Zotero as AnyZotero).Attachments.getByItem(parentItemID);
    const nameSet = new Set<string>();
    for (const att of existingAttachments) {
      const name = this.getAttachmentName(att);
      if (name) nameSet.add(name.toLowerCase());
    }
    return nameSet;
  }

  /**
   * Merge items into a primary item, following Zotero's official mergeItems.mjs pattern.
   *
   * - Single executeTransaction wrapping all operations
   * - save() (not saveTx()) inside transaction
   * - otherItem.deleted = true (trash, not permanent delete)
   * - Migrates: notes (with replaceItemKey), tags, collections, relations
   * - Skips attachments with names that already exist on primary
   */
  async mergeItems(
    primaryItemID: number,
    secondaryItemID: number,
    options: { mergeAttachments?: boolean; mergeNotes?: boolean; mergeTags?: boolean } = {}
  ): Promise<MergeResult> {
    await this.ensureReady();

    if (primaryItemID === secondaryItemID) {
      return { success: false, error: "Cannot merge an item with itself" };
    }

    const { mergeAttachments = true, mergeNotes = true, mergeTags = true } = options;

    // Pre-fetch data outside the transaction to minimize lock time
    const primary = await (Zotero as AnyZotero).Items.get(primaryItemID);
    const secondary = await (Zotero as AnyZotero).Items.get(secondaryItemID);
    if (!primary || !secondary) {
      return { success: false, error: "One or both items not found" };
    }

    const skippedAttachments: string[] = [];

    // Pre-fetch attachments outside transaction
    const attachmentsToMove: any[] = [];
    if (mergeAttachments) {
      const existingNames = await this.getAttachmentNameSet(primaryItemID);
      const attachments = await (Zotero as AnyZotero).Attachments.getByItem(secondaryItemID);
      for (const attachment of attachments) {
        const name = this.getAttachmentName(attachment);
        if (name && existingNames.has(name.toLowerCase())) {
          skippedAttachments.push(name);
          continue;
        }
        attachmentsToMove.push(attachment);
      }
    }

    // Pre-fetch notes outside transaction
    let notesToMove: any[] = [];
    if (mergeNotes) {
      const noteIDs = secondary.getNotes(true);
      const notes = await Promise.all(
        noteIDs.map((id: number) => (Zotero as AnyZotero).Items.getAsync(id)),
      );
      notesToMove = notes.filter(Boolean);
    }

    return await Zotero.DB.executeTransaction(async () => {
      // ---- Move attachments from secondary to primary ----
      for (const attachment of attachmentsToMove) {
        attachment.parentItemID = primaryItemID;
        await attachment.save();
      }

      // ---- Move notes from secondary to primary ----
      for (const note of notesToMove) {
        note.parentItemID = primaryItemID;
        (Zotero as AnyZotero).Notes.replaceItemKey(note, secondary.key, primary.key);
        await note.save();
      }

      // ---- Merge tags from secondary ----
      if (mergeTags) {
        const secondaryTags = secondary.getTags();
        for (const tag of secondaryTags) {
          const tagName = tag.tag;
          if (primary.hasTag(tagName)) {
            // Skip if primary already has this manual tag
            const type = primary.getTagType(tagName);
            if (type === 0) continue;
            primary.addTag(tagName, tag.type);
          } else {
            primary.addTag(tagName, tag.type);
          }
        }
      }

      // ---- Add primary to secondary's collections ----
      const secondaryCollections = secondary.getCollections();
      for (const collectionID of secondaryCollections) {
        primary.addToCollection(collectionID);
      }

      // ---- Move relations from secondary to primary ----
      try {
        await this.moveRelations(secondary, primary);
      } catch (e: any) {
        // Relation migration is best-effort
        Zotero.debug(`DuplicateAdapter.mergeItems: relation migration failed: ${e.message}`);
      }

      // ---- Trash secondary item (NOT permanent delete) ----
      secondary.deleted = true;

      // ---- Save all modified items ----
      await primary.save();
      await secondary.save();

      const result: MergeResult = { success: true, primaryItemID };
      if (skippedAttachments.length > 0) {
        result.skippedAttachments = skippedAttachments;
      }
      return result;
    });
  }

  /**
   * Move relations from fromItem to toItem (based on Zotero's mergeItems.mjs).
   * Requires active transaction.
   */
  private async moveRelations(fromItem: Zotero.Item, toItem: Zotero.Item): Promise<void> {
    const Zotero2 = Zotero as AnyZotero;

    const replPred = Zotero2.Relations.replacedItemPredicate;
    const fromURI = Zotero2.URI.getItemURI(fromItem);
    const toURI = Zotero2.URI.getItemURI(toItem);

    // Copy relations from -> to
    const oldRelations: Record<string, string[]> = fromItem.getRelations() as any;
    for (const pred in oldRelations) {
      oldRelations[pred].forEach((obj: string) => {
        if (obj !== toURI) {
          toItem.addRelation(pred as any, obj);
        }
      });
    }

    // Remove merge-tracking relations from fromItem
    const replItems = fromItem.getRelationsByPredicate(replPred);
    for (const replItem of replItems) {
      fromItem.removeRelation(replPred, replItem);
    }

    // Update items in library that point to fromItem to point to toItem
    try {
      const rels = await Zotero2.Relations.getByObject("item", fromURI);
      for (const rel of rels) {
        if (rel.predicate === replPred) continue;
        if (rel.subject.libraryID !== toItem.libraryID) continue;
        if (rel.subject.id === toItem.id) continue;
        rel.subject.removeRelation(rel.predicate, fromURI);
        rel.subject.addRelation(rel.predicate, toURI);
        await rel.subject.save();
      }
    } catch (e: any) {
      // Relation update is best-effort
      Zotero.debug(`moveRelations: library relation update failed: ${e.message}`);
    }

    await fromItem.save();
    await toItem.save();
  }

  private async serializeItem(item: Zotero.Item): Promise<DuplicateItem> {
    return {
      id: item.id,
      key: item.key,
      title: item.title || "",
      year: item.date ? new Date(item.date).getFullYear() : null,
      doi: item.DOI || null,
      isbn: item.ISBN || null,
      creators: item.creators?.map((c: any) => ({
        name: c.name || "",
        firstName: c.firstName || "",
        lastName: c.lastName || "",
        field: c.field || "author",
      })) || [],
      itemType: item.itemType,
      url: item.URL || null,
    };
  }

  /**
   * Estimate similarity score between items in a set (heuristic).
   */
  private estimateSimilarity(items: Zotero.Item[]): number {
    if (items.length < 2) return 1;
    const [a, b] = items;

    let matches = 0;
    let totalChecks = 0;

    // DOI match (strong evidence)
    totalChecks++;
    if (a.DOI && b.DOI && a.DOI.toLowerCase() === b.DOI.toLowerCase()) {
      matches += 2;
    }

    // ISBN match
    totalChecks++;
    if (a.ISBN && b.ISBN && a.ISBN === b.ISBN) {
      matches += 2;
    }

    // Title match
    totalChecks++;
    if (a.title && b.title && a.title.trim().toLowerCase() === b.title.trim().toLowerCase()) {
      matches++;
    }

    // Year match
    totalChecks++;
    const yearA = a.date ? new Date(a.date).getFullYear() : null;
    const yearB = b.date ? new Date(b.date).getFullYear() : null;
    if (yearA && yearB && yearA === yearB) {
      matches++;
    }

    // Creator count similarity
    totalChecks++;
    const creatorsA = a.creators?.length ?? 0;
    const creatorsB = b.creators?.length ?? 0;
    if (creatorsA > 0 && creatorsB > 0 && Math.abs(creatorsA - creatorsB) <= 1) {
      matches += 0.5;
    }

    return Math.min(matches / totalChecks, 1);
  }
}

const DuplicateAdapter = new DuplicateAdapterClass();
export default DuplicateAdapter;
