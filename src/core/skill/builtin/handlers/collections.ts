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

    await Zotero.DB.executeTransaction(async () => {
      await collection.addItems(args.itemIds);
    });

    return {
      itemIds: args.itemIds,
      collectionId: args.collectionId,
      total: args.itemIds.length,
      success: true,
    };
  },

  async getCollections(args: { includeItemCount?: boolean }): Promise<any> {
    const sql = "SELECT collectionID FROM collections WHERE deleted = 0";
    const rows = (await Zotero.DB.queryAsync(sql)) as Array<{ collectionID: number }>;

    const result = [];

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
