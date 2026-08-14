/**
 * `relate-items` handler — generic Zotero related-items (dc:relation)
 * management. Previously relations were ONLY writable through reference-
 * resolution tools (link-citations / import-missing-references); the manual
 * "these two papers are related" intent had no tool.
 *
 * Uses the typed relatedItems API (item.addRelatedItem / removeRelatedItem /
 * relatedItems keys). Undo is handled via capturePreState/undoLibrary arms
 * that snapshot relatedItems keys (same pattern as link-citations).
 */

const handlers = {
  async relateItems(args: {
    action: "add" | "list" | "remove";
    itemId?: number;
    relatedItemIds?: number[];
  }): Promise<any> {
    switch (args.action) {
      case "add":
      case "remove": {
        if (!args.itemId) throw new Error("itemId is required");
        if (!args.relatedItemIds?.length) throw new Error("relatedItemIds (non-empty) is required");
        if (args.relatedItemIds.includes(args.itemId)) {
          throw new Error("relatedItemIds must not include itemId itself");
        }
        const item = await Zotero.Items.getAsync(args.itemId);
        if (!item) throw new Error(`Item ${args.itemId} not found`);

        const adding = args.action === "add";
        const results: any[] = [];
        await Zotero.DB.executeTransaction(async () => {
          for (const relatedId of args.relatedItemIds!) {
            try {
              const related = await Zotero.Items.getAsync(relatedId);
              if (!related) throw new Error(`Item ${relatedId} not found`);
              // addRelatedItem returns false when already related (idempotent);
              // removeRelatedItem returns false when not related.
              const changed = adding
                ? (item as any).addRelatedItem(related)
                : await (item as any).removeRelatedItem(related);
              results.push({ relatedItemId: relatedId, success: true, changed });
            } catch (e: any) {
              results.push({ relatedItemId: relatedId, success: false, error: e.message });
            }
          }
          await (item as any).save();
        });

        return {
          itemId: args.itemId,
          total: args.relatedItemIds.length,
          succeeded: results.filter((r) => r.success).length,
          failed: results.filter((r) => !r.success).length,
          results,
        };
      }
      case "list": {
        if (!args.itemId) throw new Error("itemId is required");
        const item = await Zotero.Items.getAsync(args.itemId);
        if (!item) throw new Error(`Item ${args.itemId} not found`);
        const keys: string[] = (item as any).relatedItems ?? [];
        const related = [];
        for (const key of keys) {
          const relatedItem = await (Zotero.Items as any).getAsyncFromLibraryKey
            ? await (Zotero.Items as any).getAsyncFromLibraryKey(key)
            : (Zotero.Items as any).getByLibraryAndKey
              ? (Zotero.Items as any).getByLibraryAndKey(...(key.split("_") as [number, string]))
              : null;
          if (!relatedItem) continue;
          related.push({
            id: relatedItem.id,
            title: relatedItem.getField?.("title") || `Item ${relatedItem.id}`,
            itemType: relatedItem.itemType,
          });
        }
        return { itemId: args.itemId, total: related.length, related };
      }
      default:
        throw new Error(`Unknown action "${args.action}". Use one of: add, list, remove.`);
    }
  },
};

export default handlers;
