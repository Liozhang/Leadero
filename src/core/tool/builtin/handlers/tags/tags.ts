/** tags tool handlers. */

import maintenanceHandlers from "../maintenance";
import { getItemIdsByTagName } from "./tagItems";

const handlers = {

  async updateTags(args: { itemIds: number[]; action: "add" | "remove" | "set"; tags: string[] }): Promise<any> {
    const results: any[] = [];
    const isSingle = args.itemIds.length === 1;

    await Zotero.DB.executeTransaction(async () => {
      for (const itemId of args.itemIds) {
        try {
          const item = await Zotero.Items.getAsync(itemId);
          if (!item) {
            results.push({ itemId, success: false, error: "Item not found" });
            continue;
          }

          if (args.action === "set") {
            const existingTags = item.getTags();
            for (const tagObj of existingTags) {
              item.removeTag(tagObj.tag);
            }
            for (const tag of args.tags) {
              item.addTag(tag);
            }
          } else if (args.action === "add") {
            for (const tag of args.tags) {
              item.addTag(tag);
            }
          } else {
            for (const tag of args.tags) {
              item.removeTag(tag);
            }
          }

          await item.save();
          results.push({
            itemId,
            success: true,
            allTags: item.getTags().map((t) => t.tag),
          });
        } catch (e: any) {
          results.push({ itemId, success: false, error: e.message });
        }
      }
    });

    if (isSingle && results.length === 1 && results[0].success) {
      return { id: args.itemIds[0], success: true, ...results[0] };
    }

    return {
      total: args.itemIds.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },

  /**
   * `manage-tags` handler — tag-VOCABULARY lifecycle (library-wide), in one
   * action-dispatch tool. Absorbs analyze-tags / merge-tags and adds
   * list / rename / delete. Per-item tag edits live in `modify-items`
   * (addTags / removeTags / setTags ops) — this tool manages the tags
   * themselves, not item assignments.
   */
  async manageTags(args: {
    action: "analyze" | "list" | "merge" | "rename" | "delete";
    tag?: string;
    newTag?: string;
    sourceTags?: string[];
    targetTag?: string;
    dryRun?: boolean;
    libraryID?: number;
    includeOrphans?: boolean;
  }): Promise<any> {
    switch (args.action) {
      case "analyze":
        return (maintenanceHandlers as any).tagsAnalyze({
          libraryID: args.libraryID,
          includeOrphans: args.includeOrphans,
        });
      case "list": {
        // Light-weight listing (counts only) — reuses the tagsAnalyze count SQL
        // shape without the analysis passes.
        const libraryID = args.libraryID ?? 0;
        const rows = (await Zotero.DB.queryAsync(
          `SELECT t.name AS name, COUNT(it.itemID) AS count
           FROM tags t
           JOIN itemTags it ON it.tagID = t.tagID
           JOIN items i ON i.itemID = it.itemID
           WHERE i.libraryID = ?
             AND i.itemTypeID NOT IN (1, 14)
             AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
           GROUP BY t.name
           ORDER BY count DESC`,
          [libraryID],
        )) as Array<{ name: string; count: number }>;
        return {
          total: rows.length,
          tags: rows,
          hint: rows.length === 0 ? "No tags in use." : "Use merge/rename/delete to clean up the vocabulary.",
        };
      }
      case "merge": {
        if (!args.sourceTags?.length) throw new Error("sourceTags is required for action=merge");
        if (!args.targetTag) throw new Error("targetTag is required for action=merge");
        return (maintenanceHandlers as any).tagsMerge({
          sourceTags: args.sourceTags,
          targetTag: args.targetTag,
          dryRun: args.dryRun,
        });
      }
      case "rename": {
        if (!args.tag) throw new Error("tag is required for action=rename");
        if (!args.newTag) throw new Error("newTag is required for action=rename");
        // Rename = single-source merge onto the native Zotero.Tags.rename primitive
        return (maintenanceHandlers as any).tagsMerge({
          sourceTags: [args.tag],
          targetTag: args.newTag,
          dryRun: args.dryRun,
        });
      }
      case "delete": {
        if (!args.tag) throw new Error("tag is required for action=delete");
        // Zotero.Items.getByTag does not exist — resolve via
        // Tags.getID + Tags.getTagItems across all libraries (tagItems.ts).
        const tagItemIds = await getItemIdsByTagName(args.tag);
        if (args.dryRun !== false) {
          return {
            dryRun: true,
            tag: args.tag,
            affectedItems: tagItemIds,
            note: "Dry run — nothing deleted. Re-call with dryRun=false to remove the tag from all items.",
          };
        }
        const results: any[] = [];
        for (let i = 0; i < tagItemIds.length; i += 50) {
          const batch = (await Zotero.Items.getAsync(tagItemIds.slice(i, i + 50)))
            .filter(Boolean) as any[];
          await Zotero.DB.executeTransaction(async () => {
            for (const item of batch) {
              try {
                item.removeTag(args.tag!);
                await item.save();
                results.push({ itemId: item.id, success: true });
              } catch (e: any) {
                results.push({ itemId: item.id, success: false, error: e.message });
              }
            }
          });
        }
        return {
          tag: args.tag,
          total: tagItemIds.length,
          succeeded: results.filter((r) => r.success).length,
          failed: results.filter((r) => !r.success).length,
          results,
        };
      }
      default:
        throw new Error(
          `Unknown action "${args.action}". Use one of: analyze, list, merge, rename, delete.`,
        );
    }
  },

};

export default handlers;
