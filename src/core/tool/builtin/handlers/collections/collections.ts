/** collections skill handlers. */

/**
 * SQL fragment shared by list/search: exclude trashed collections.
 * (Same trash-exclusion pattern as listAllItems in items/crud.ts.)
 */
const NOT_TRASHED_SQL = `NOT EXISTS (SELECT 1 FROM deletedCollections dc WHERE dc.collectionID = c.collectionID)`;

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

  /**
   * `manage-collections` handler — collection-object lifecycle in one
   * action-dispatch tool. Absorbs create-collection / list-collections and
   * adds rename / reparent / name-search. Deletion is NOT here: it lives in
   * the `trash` tool (targetType=collection) so the whole delete lifecycle
   * (delete → list → restore → empty) stays in one place.
   */
  async manageCollections(args: {
    action: "create" | "rename" | "move" | "list" | "search";
    name?: string;
    collectionId?: number;
    parentCollectionId?: number | null;
    query?: string;
    includeItemCount?: boolean;
    recursive?: boolean;
  }): Promise<any> {
    switch (args.action) {
      case "create": {
        if (!args.name) throw new Error("name is required for action=create");
        return handlers.createCollection({
          name: args.name,
          parentCollectionId: args.parentCollectionId ?? undefined,
        });
      }
      case "rename": {
        if (!args.collectionId) throw new Error("collectionId is required for action=rename");
        if (!args.name) throw new Error("name is required for action=rename");
        const collection = await Zotero.Collections.getAsync(args.collectionId);
        if (!collection) {
          throw new Error(`Collection ${args.collectionId} not found`);
        }
        const oldName = collection.name;
        collection.name = args.name;
        await collection.saveTx();
        return {
          id: args.collectionId,
          oldName,
          newName: args.name,
          success: true,
        };
      }
      case "move": {
        if (!args.collectionId) throw new Error("collectionId is required for action=move");
        const collection = await Zotero.Collections.getAsync(args.collectionId);
        if (!collection) {
          throw new Error(`Collection ${args.collectionId} not found`);
        }
        const oldParentID = collection.parentID;
        if (args.parentCollectionId == null) {
          // Move to library root
          (collection as any).parentID = false;
        } else {
          const parent = await Zotero.Collections.getAsync(args.parentCollectionId);
          if (!parent) {
            throw new Error(`Parent collection ${args.parentCollectionId} not found`);
          }
          // Guard against cycles: a collection cannot become its own descendant's child
          const descendants = (collection as any).getDescendents?.(false, "collection", false) ?? [];
          if (descendants.some((d: any) => d.id === args.parentCollectionId) ||
              args.parentCollectionId === args.collectionId) {
            throw new Error(
              `Cannot move collection ${args.collectionId} under ${args.parentCollectionId}: that would create a cycle`,
            );
          }
          (collection as any).parentID = parent.id;
        }
        await collection.saveTx();
        return {
          id: args.collectionId,
          name: collection.name,
          oldParentID: oldParentID || null,
          newParentID: args.parentCollectionId ?? null,
          success: true,
        };
      }
      case "list": {
        return handlers.getCollections({
          includeItemCount: args.includeItemCount,
          parentCollectionId: args.parentCollectionId ?? undefined,
          recursive: args.recursive,
        });
      }
      case "search": {
        if (!args.query) throw new Error("query is required for action=search");
        // SQLite LIKE is case-insensitive for ASCII by default; escape wildcards in the query
        const escaped = args.query.replace(/([%_\\])/g, "\\$1");
        const rows = (await Zotero.DB.queryAsync(
          `SELECT c.collectionID FROM collections c
           WHERE ${NOT_TRASHED_SQL} AND c.collectionName LIKE ? ESCAPE '\\'
           ORDER BY c.collectionName`,
          [`%${escaped}%`],
        )) as Array<{ collectionID: number }>;

        const collections = [];
        for (const row of rows) {
          const collection = await Zotero.Collections.getAsync(row.collectionID);
          if (!collection) continue;
          collections.push({
            id: collection.id,
            name: collection.name,
            parentID: collection.parentID,
          });
        }
        return { total: collections.length, query: args.query, collections };
      }
      default:
        throw new Error(
          `Unknown action "${args.action}". Use one of: create, rename, move, list, search.`,
        );
    }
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
            // addItem is async (requireTransaction + item.save inside,
            // collection.js:412) — it MUST be awaited before the surrounding
            // executeTransaction commits, or the save races the COMMIT.
            await Zotero.DB.executeTransaction(async () => { await fresh.addItem(itemId); });
            added = true;
          } catch (e) {             Zotero.debug("[Leadero] src\core\tool\builtin\handlers\collections\collections: " + e);  /* retry */ }
        } else {
          try {
            await Zotero.DB.executeTransaction(async () => { await collection.addItem(itemId); });
            added = true;
          } catch (e) {
            Zotero.debug("[Leadero] src\core\tool\builtin\handlers\collections\collections: " + e);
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

  // deleteCollection merged into the `trash` tool (handlers/library/manageTrash.ts)

};

export default handlers;
