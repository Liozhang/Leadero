/** Annotation UD handlers: update, delete. (Create moved to readerAnnotation.ts) */


const handlers = {

  async updateAnnotation(args: {
    annotationId: number;
    color?: string;
    comment?: string;
    text?: string;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.annotationId);
    if (!item) {
      return { success: false, error: `Annotation ${args.annotationId} not found` };
    }
    if (!item.isAnnotation()) {
      return { success: false, error: `Item ${args.annotationId} is not an annotation` };
    }

    const updated: string[] = [];

    if (args.color !== undefined) {
      item.annotationColor = args.color;
      updated.push("color");
    }
    if (args.comment !== undefined) {
      item.annotationComment = args.comment;
      updated.push("comment");
    }
    if (args.text !== undefined) {
      item.annotationText = args.text;
      updated.push("text");
    }

    if (updated.length === 0) {
      return { success: true, key: item.key, updated: [], message: "No fields to update" };
    }

    await item.saveTx();

    return { success: true, key: item.key, updated };
  },

  async deleteAnnotation(args: {
    annotationIds: number[];
  }): Promise<any> {
    const ids = args.annotationIds;
    const results: any[] = [];
    let deleted = 0;

    await Zotero.DB.executeTransaction(async () => {
      for (const annId of ids) {
        try {
          const item = await Zotero.Items.getAsync(annId);
          if (!item) {
            results.push({ annotationId: annId, success: false, error: "Not found" });
            continue;
          }
          if (!item.isAnnotation()) {
            results.push({ annotationId: annId, success: false, error: "Not an annotation" });
            continue;
          }
          // Trash (reversible) instead of erase() — the tool description
          // promises restorability and undo relies on un-trashing.
          item.deleted = true;
          await item.save({ tx: false });
          deleted++;
          results.push({ annotationId: annId, success: true });
        } catch (e: any) {
          results.push({ annotationId: annId, success: false, error: e.message });
        }
      }
    });

    return { success: true, deleted, total: ids.length, results };
  },

};

export default handlers;
