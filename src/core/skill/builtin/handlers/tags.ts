/** tags skill handlers. */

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

};

export default handlers;
