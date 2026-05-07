/**
 * DuplicateDetector - UI for duplicate detection
 *
 * Provides interface for scanning and managing duplicate items.
 *
 * @module ui/semantic/DuplicateDetector
 */

import SemanticSearch from '../../core/search/SemanticSearch';

export interface DuplicateGroup {
  itemID: number;
  title: string;
  duplicateIDs: number[];
  confidence: number;
  reason: string;
  action?: 'keep' | 'merge' | 'delete';
}

export class DuplicateDetector {
  async scanLibrary(
    threshold: number,
    onProgress?: (current: number, total: number) => void
  ): Promise<DuplicateGroup[]> {
    try {
      const results = await SemanticSearch.scanLibraryForDuplicates(
        threshold,
        onProgress
      );

      return results.map(result => {
        const item = Zotero.Items.get(result.itemID);
        const title = item ? item.getDisplayName() : `Item ${result.itemID}`;

        return {
          itemID: result.itemID,
          title,
          duplicateIDs: result.duplicateIDs,
          confidence: result.confidence,
          reason: result.reason,
        };
      });
    } catch (error: any) {
      throw error;
    }
  }

  /**
   * Merge duplicate items
   * Keeps the first item, merges notes/tags, deletes others
   */
  async mergeDuplicates(group: DuplicateGroup): Promise<void> {
    const mainItem = Zotero.Items.get(group.itemID);
    if (!mainItem) {
      throw new Error('Main item not found');
    }

    for (const dupID of group.duplicateIDs) {
      const dupItem = Zotero.Items.get(dupID);
      if (!dupItem) continue;

      try {
        const notes = dupItem.getNotes();
        for (const noteID of notes) {
          const note = Zotero.Items.get(noteID);
          if (note) {
            note.parentItemID = group.itemID;
            await note.saveTx();
          }
        }

        const tags = dupItem.getTags();
        const mainTags = mainItem.getTags().map(t => t.tag);

        for (const tag of tags) {
          if (!mainTags.includes(tag.tag)) {
            mainItem.addTag(tag.tag);
          }
        }

        await mainItem.saveTx();

        await dupItem.eraseTx();

      } catch (e) {
        Zotero.debug("[Leadero] Duplicate merge error: " + e);
      }
    }
  }

  async deleteDuplicates(group: DuplicateGroup): Promise<void> {
    for (const dupID of group.duplicateIDs) {
      const item = Zotero.Items.get(dupID);
      if (item) {
        await item.eraseTx();
      }
    }
  }

  skipGroup(group: DuplicateGroup): void {
  }
}

export default new DuplicateDetector();
