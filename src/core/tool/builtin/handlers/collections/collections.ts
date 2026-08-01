/** collections skill handlers. */

const handlers = {

  async createCollection(args: { name: string; parentCollectionId?: number }): Promise<any> {
    const collection = new Zotero.Collection();
    collection.name = args.name;

    if (args.parentCollectionId) {
      const parent = await Zotero.Collections.getAsync(args.parentCollectionId);
      if (parent) {
        collection.parentID = parent.id;
      }
    }

    await collection.saveTx();

    return {
      id: collection.id,
      name: collection.name,
      success: true,
    };
  },

  async addToCollection(args: { itemIds: number[]; collectionId: number }): Promise<any> {
    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) {
      throw new Error(`Collection ${args.collectionId} not found`);
    }

    const failed: number[] = [];
    const MAX_RETRIES = 2;
    const RETRY_DELAY_MS = 150;

    for (const itemId of args.itemIds) {
      let added = false;
      for (let attempt = 0; attempt <= MAX_RETRIES && !added; attempt++) {
        if (attempt > 0) {
          // Give Zotero time to sync the item to the items table
          await new Promise(r => setTimeout(r, RETRY_DELAY_MS * attempt));
          // Re-fetch collection in case the transaction was rolled back
          const fresh = await Zotero.Collections.getAsync(args.collectionId);
          if (!fresh) break;
          try {
            await Zotero.DB.executeTransaction(async () => { fresh.addItem(itemId); });
            added = true;
          } catch { /* retry */ }
        } else {
          try {
            await Zotero.DB.executeTransaction(async () => { collection.addItem(itemId); });
            added = true;
          } catch {
            // Retry
          }
        }
      }
      if (!added) failed.push(itemId);
    }

    return {
      itemIds: args.itemIds,
      collectionId: args.collectionId,
      total: args.itemIds.length,
      failed: failed.length > 0 ? failed : undefined,
      success: true,
    };
  },

  async getCollections(args: { includeItemCount?: boolean; parentCollectionId?: number; recursive?: boolean }): Promise<any> {
    let sql = `SELECT collectionID FROM collections c
      WHERE NOT EXISTS (SELECT 1 FROM deletedCollections dc WHERE dc.collectionID = c.collectionID)`;
    const params: number[] = [];

    if (args.parentCollectionId) {
      sql += " AND parentCollectionID = ?";
      params.push(args.parentCollectionId);
    }

    const rows = (await Zotero.DB.queryAsync(sql, params)) as Array<{ collectionID: number }>;

    const result = [];
    const MAX_RECURSIVE_ITEMS = 500;

    for (const row of rows) {
      const collection = await Zotero.Collections.getAsync(row.collectionID);
      if (!collection) continue;

      const info: any = {
        id: collection.id,
        name: collection.name,
        parentID: collection.parentID,
      };

      if (args.includeItemCount) {
        const childIds = collection.getChildItems();
        info.itemCount = childIds.length;
      }

      if (args.recursive) {
        // Collect all descendant collections (excluding trashed)
        const descendants = collection.getDescendents(false, 'collection', false);
        const treeIds = [collection.id, ...descendants.map((c: any) => c.id)];

        const allItems: any[] = [];
        for (const colId of treeIds) {
          if (allItems.length >= MAX_RECURSIVE_ITEMS) break;
          const col = await Zotero.Collections.getAsync(colId);
          if (!col) continue;
          const childItems = col.getChildItems();
          for (const item of childItems) {
            if (allItems.length >= MAX_RECURSIVE_ITEMS) break;
            const zItem = Zotero.Items.get(item.id);
            if (!zItem || zItem.isNote() || zItem.isAttachment()) continue;
            allItems.push({
              id: zItem.id,
              title: zItem.getField("title") || "",
              firstCreator: zItem.getField("firstCreator") || "",
              date: zItem.getField("date") || "",
              itemType: zItem.itemType,
              collectionId: colId,
            });
          }
        }

        if (allItems.length > 0) {
          info.items = allItems;
          info.totalItemsInTree = allItems.length;
        }
      }

      result.push(info);
    }

    return {
      total: result.length,
      collections: result,
    };
  },

  async removeFromCollection(args: { itemIds: number[]; collectionId: number }): Promise<any> {
    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) {
      throw new Error(`Collection ${args.collectionId} not found`);
    }

    await Zotero.DB.executeTransaction(async () => {
      await collection.removeItems(args.itemIds);
    });

    return {
      itemIds: args.itemIds,
      collectionId: args.collectionId,
      total: args.itemIds.length,
      success: true,
    };
  },

  async moveToCollection(args: { itemIds: number[]; fromCollectionId?: number; toCollectionId: number }): Promise<any> {
    const targetCollection = await Zotero.Collections.getAsync(args.toCollectionId);
    if (!targetCollection) {
      throw new Error(`Target collection ${args.toCollectionId} not found`);
    }

    let fromCollection: any = null;
    if (args.fromCollectionId) {
      fromCollection = await Zotero.Collections.getAsync(args.fromCollectionId);
      if (!fromCollection) {
        throw new Error(`Source collection ${args.fromCollectionId} not found`);
      }
    }

    await Zotero.DB.executeTransaction(async () => {
      if (args.fromCollectionId && fromCollection) {
        await fromCollection.removeItems(args.itemIds);
      }
      await targetCollection.addItems(args.itemIds);
    });

    return {
      total: args.itemIds.length,
      succeeded: args.itemIds.length,
      failed: 0,
    };
  },

  async deleteCollection(args: { collectionId: number }): Promise<any> {
    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) {
      throw new Error(`Collection ${args.collectionId} not found`);
    }

    const name = collection.name;
    const childItems = collection.getChildItems();
    // getDescendents returns all nested collections and items recursively
    const descendents = collection.getDescendents(false, 'collection', false);
    const subcollectionCount = descendents.length;
    // Setting deleted=true triggers Zotero.Collection.trash() during saveTx(),
    // which recursively moves all descendent subcollections to trash as well.
    collection.deleted = true;
    await collection.saveTx();

    return {
      id: args.collectionId,
      name,
      success: true,
      note: "Collection and its subcollections moved to trash. Items inside are preserved in the library.",
      affectedItemCount: childItems.length,
      affectedSubcollectionCount: subcollectionCount,
    };
  },

};

export default handlers;
