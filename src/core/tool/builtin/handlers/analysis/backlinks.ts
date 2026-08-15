/** Analysis handlers — item backlinks. */

const handlers = {
  async findItemBacklinks(args: {
    itemId: number;
    includeTransitive?: boolean;
  }): Promise<any> {
    const item = Zotero.Items.get(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const itemURI = Zotero.URI.getItemURI(item);

    // Direct: find items whose relations point to us
    const sql = `SELECT itemID FROM itemRelations WHERE object = ?`;
    const rows = await Zotero.DB.queryAsync(sql, [itemURI]);

    const backlinks = [];
    for (const row of rows) {
      // getAsync (not sync get): IDs from raw SQL can be registered-but-
      // unloaded, where sync get() throws UnloadedDataException instead of
      // returning false (dataObjects.js:120).
      const sourceItem = await Zotero.Items.getAsync(row.itemID);
      if (!sourceItem || sourceItem.isNote() || sourceItem.isAttachment()) continue;

      // Find which predicate links to us
      const rels = sourceItem.getRelations();
      let relationType = "dc:relation";
      for (const [pred, objs] of Object.entries(rels)) {
        if ((objs as string[]).includes(itemURI)) {
          relationType = pred;
          break;
        }
      }

      backlinks.push({
        itemId: sourceItem.id,
        title: sourceItem.getField("title"),
        firstCreator: sourceItem.getField("firstCreator"),
        relationType,
        date: sourceItem.getField("date"),
      });
    }

    // Transitive: BFS depth 2
    if (args.includeTransitive) {
      const visited = new Set([args.itemId]);
      const queue = [...backlinks.map(b => b.itemId)];
      while (queue.length > 0) {
        const currentId = queue.shift()!;
        if (visited.has(currentId)) continue;
        visited.add(currentId);
        const currentItem = await Zotero.Items.getAsync(currentId);
        if (!currentItem) continue;
        const currentURI = Zotero.URI.getItemURI(currentItem);
        const tRows = await Zotero.DB.queryAsync(sql, [currentURI]);
        for (const tRow of tRows) {
          if (visited.has(tRow.itemID)) continue;
          const tItem = await Zotero.Items.getAsync(tRow.itemID);
          if (!tItem || tItem.isNote() || tItem.isAttachment()) continue;
          if (!backlinks.find(b => b.itemId === tItem.id)) {
            backlinks.push({
              itemId: tItem.id,
              title: tItem.getField("title"),
              firstCreator: tItem.getField("firstCreator"),
              relationType: "transitive",
              date: tItem.getField("date"),
            });
          }
          queue.push(tItem.id);
        }
        if (visited.size > 100) break; // Safety limit
      }
    }

    return { itemId: args.itemId, total: backlinks.length, backlinks };
  },
};

export default handlers;
