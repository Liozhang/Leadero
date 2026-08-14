/**
 * `trash` tool handler — full Zotero trash lifecycle in one action-dispatch tool.
 *
 * Actions:
 *   - list:    enumerate items/notes/collections currently in the trash
 *   - delete:  move items/notes/collections INTO the trash (reversible)
 *   - restore: move objects OUT of the trash (reversible)
 *   - empty:   permanently erase everything in the trash (requires confirm=true,
 *              NOT undoable — captureUndo returns null for this action)
 *
 * Absorbs the former delete-item / delete-note / delete-collection tools and
 * adds the list/restore/empty capabilities that previously had no tool wiring.
 *
 * SQL mirrors the existing trash-exclusion pattern (see items/crud.ts
 * listAllItems): the deletedItems / deletedCollections tables are the source
 * of truth for trash membership.
 */

/** Batch size for transactional erase/restore loops (matches undo/undoShared). */
const TX_CHUNK = 50;

export type TrashTargetType = "item" | "note" | "collection";

export interface ManageTrashArgs {
  action: "list" | "delete" | "restore" | "empty";
  targetType?: TrashTargetType;
  ids?: number[];
  itemType?: string;
  libraryID?: number;
  confirm?: boolean;
}

/** Rows from the deletedItems table joined with display metadata. */
export interface TrashRow {
  id: number;
  kind: "item" | "note" | "attachment";
  title: string;
  itemType?: string;
  dateDeleted: string | null;
}

interface TrashCollectionRow {
  id: number;
  name: string;
  dateDeleted: string | null;
}

async function listTrashItems(
  libraryID: number,
  itemType?: string,
): Promise<TrashRow[]> {
  let sql = `
    SELECT i.itemID, i.itemTypeID, di.dateDeleted
    FROM deletedItems di
    JOIN items i ON i.itemID = di.itemID
    WHERE i.libraryID = ?
  `;
  const params: any[] = [libraryID];
  if (itemType) {
    sql += ` AND i.itemTypeID = (SELECT it.itemTypeID FROM itemTypes it WHERE it.typeName = ?)`;
    params.push(itemType);
  }
  sql += ` ORDER BY di.dateDeleted DESC`;
  const rows = (await Zotero.DB.queryAsync(sql, params)) as Array<{
    itemID: number;
    dateDeleted: string | null;
  }>;

  const out: TrashRow[] = [];
  for (const row of rows) {
    const item = await Zotero.Items.getAsync(row.itemID);
    if (!item) continue;
    const kind = item.isNote()
      ? "note"
      : item.isAttachment()
        ? "attachment"
        : "item";
    out.push({
      id: item.id,
      kind,
      title: item.getField("title") || `Item ${item.id}`,
      itemType: kind === "item" ? item.itemType : undefined,
      dateDeleted: row.dateDeleted,
    });
  }
  return out;
}

async function listTrashCollections(libraryID: number): Promise<TrashCollectionRow[]> {
  const sql = `
    SELECT c.collectionID, dc.dateDeleted
    FROM deletedCollections dc
    JOIN collections c ON c.collectionID = dc.collectionID
    WHERE c.libraryID = ?
    ORDER BY dc.dateDeleted DESC
  `;
  const rows = (await Zotero.DB.queryAsync(sql, [libraryID])) as Array<{
    collectionID: number;
    dateDeleted: string | null;
  }>;

  const out: TrashCollectionRow[] = [];
  for (const row of rows) {
    const collection = await Zotero.Collections.getAsync(row.collectionID);
    if (!collection) continue;
    out.push({
      id: collection.id,
      name: collection.name,
      dateDeleted: row.dateDeleted,
    });
  }
  return out;
}

/** Split ids into trashed item IDs vs trashed collection IDs via one query each. */
async function classifyTrashedIds(
  ids: number[],
): Promise<{ itemIds: number[]; collectionIds: number[]; unknownIds: number[] }> {
  const itemIds: number[] = [];
  const collectionIds: number[] = [];
  const unknownIds: number[] = [];
  if (ids.length === 0) return { itemIds, collectionIds, unknownIds };

  const placeholders = ids.map(() => "?").join(",");
  const itemRows = (await Zotero.DB.queryAsync(
    `SELECT itemID FROM deletedItems WHERE itemID IN (${placeholders})`,
    ids,
  )) as Array<{ itemID: number }>;
  const collectionRows = (await Zotero.DB.queryAsync(
    `SELECT collectionID FROM deletedCollections WHERE collectionID IN (${placeholders})`,
    ids,
  )) as Array<{ collectionID: number }>;

  const itemSet = new Set(itemRows.map((r) => r.itemID));
  const collectionSet = new Set(collectionRows.map((r) => r.collectionID));
  for (const id of ids) {
    if (itemSet.has(id)) itemIds.push(id);
    else if (collectionSet.has(id)) collectionIds.push(id);
    else unknownIds.push(id);
  }
  return { itemIds, collectionIds, unknownIds };
}

const handlers = {
  async manageTrash(args: ManageTrashArgs): Promise<any> {
    switch (args.action) {
      case "list":
        return listAction(args);
      case "delete":
        return deleteAction(args);
      case "restore":
        return restoreAction(args);
      case "empty":
        return emptyAction(args);
      default:
        throw new Error(
          `Unknown action "${args.action}". Use one of: list, delete, restore, empty.`,
        );
    }
  },
};

async function listAction(args: ManageTrashArgs): Promise<any> {
  const libraryID = args.libraryID ?? 0;
  const wantItems = !args.targetType || args.targetType === "item" || args.targetType === "note";
  const wantCollections = !args.targetType || args.targetType === "collection";

  const items = wantItems ? await listTrashItems(libraryID, args.itemType) : [];
  // listTrashItems returns notes/attachments too — filter by targetType when given
  const filtered =
    args.targetType === "note"
      ? items.filter((r) => r.kind === "note")
      : args.targetType === "item"
        ? items.filter((r) => r.kind === "item")
        : items;
  const collections = wantCollections ? await listTrashCollections(libraryID) : [];

  return {
    total: filtered.length + collections.length,
    items: filtered,
    collections,
    hint:
      filtered.length + collections.length === 0
        ? "Trash is empty."
        : "Use restore with these ids to recover objects, or empty with confirm=true to purge permanently.",
  };
}

async function deleteAction(args: ManageTrashArgs): Promise<any> {
  const ids = args.ids || [];
  if (ids.length === 0) {
    throw new Error("ids is required for action=delete");
  }
  const targetType = args.targetType || "item";
  const results: any[] = [];

  if (targetType === "collection") {
    for (const id of ids) {
      try {
        const collection = await Zotero.Collections.getAsync(id);
        if (!collection) throw new Error(`Collection ${id} not found`);
        const name = collection.name;
        const childItems = (collection as any).getChildItems?.() ?? [];
        const descendents = (collection as any).getDescendents?.(false, "collection", false) ?? [];
        // deleted=true triggers Zotero.Collection.trash() during saveTx(),
        // recursively moving descendent subcollections to trash as well.
        (collection as any).deleted = true;
        await collection.saveTx();
        results.push({
          id,
          type: "collection",
          name,
          success: true,
          affectedItemCount: childItems.length,
          affectedSubcollectionCount: descendents.length,
          note: "Collection and subcollections moved to trash. Items inside stay in the library.",
        });
      } catch (e: any) {
        results.push({ id, success: false, error: e.message });
      }
    }
  } else {
    for (const id of ids) {
      try {
        await Zotero.DB.executeTransaction(async () => {
          const item = await Zotero.Items.getAsync(id);
          if (!item) throw new Error(`Item ${id} not found`);
          if (targetType === "note" && !item.isNote()) {
            throw new Error(`Item ${id} is not a note`);
          }
          const title = item.getField("title") || `Item ${id}`;
          (item as any).deleted = true;
          await (item as any).save();
          results.push({ id, type: targetType === "note" ? "note" : "item", title, success: true, deleted: true });
        });
      } catch (e: any) {
        results.push({ id, success: false, error: e.message });
      }
    }
  }

  return {
    total: ids.length,
    succeeded: results.filter((r) => r.success).length,
    failed: results.filter((r) => !r.success).length,
    results,
    note: "Objects were moved to the Zotero trash and can be restored with trash(action=restore).",
  };
}

async function restoreAction(args: ManageTrashArgs): Promise<any> {
  const ids = args.ids || [];
  if (ids.length === 0) {
    throw new Error("ids is required for action=restore");
  }
  // Trash membership disambiguates item vs collection ids (both id spaces can
  // collide numerically, so probing both tables is safer than getAsync order).
  const { itemIds, collectionIds, unknownIds } = await classifyTrashedIds(ids);
  const results: any[] = [];

  for (let i = 0; i < collectionIds.length; i += TX_CHUNK) {
    const batch = collectionIds.slice(i, i + TX_CHUNK);
    await Zotero.DB.executeTransaction(async () => {
      for (const id of batch) {
        try {
          const collection = await Zotero.Collections.getAsync(id);
          if (!collection) throw new Error(`Collection ${id} not found`);
          (collection as any).deleted = false;
          // save() (not saveTx) because we are already inside executeTransaction
          await (collection as any).save();
          results.push({ id, type: "collection", name: collection.name, success: true });
        } catch (e: any) {
          results.push({ id, success: false, error: e.message });
        }
      }
    });
  }

  for (let i = 0; i < itemIds.length; i += TX_CHUNK) {
    const batch = itemIds.slice(i, i + TX_CHUNK);
    await Zotero.DB.executeTransaction(async () => {
      for (const id of batch) {
        try {
          const item = await Zotero.Items.getAsync(id);
          if (!item) throw new Error(`Item ${id} not found`);
          (item as any).deleted = false;
          await (item as any).save();
          results.push({
            id,
            type: item.isNote() ? "note" : "item",
            title: item.getField("title") || `Item ${id}`,
            success: true,
          });
        } catch (e: any) {
          results.push({ id, success: false, error: e.message });
        }
      }
    });
  }

  for (const id of unknownIds) {
    results.push({ id, success: false, error: "Not found in trash" });
  }

  return {
    total: ids.length,
    succeeded: results.filter((r) => r.success).length,
    failed: results.filter((r) => !r.success).length,
    results,
  };
}

async function emptyAction(args: ManageTrashArgs): Promise<any> {
  if (args.confirm !== true) {
    throw new Error(
      "empty permanently erases everything in the trash and cannot be undone. " +
        "Confirm with the user first, then call again with confirm=true.",
    );
  }
  const libraryID = args.libraryID ?? 0;
  const itemRows = (await Zotero.DB.queryAsync(
    `SELECT di.itemID FROM deletedItems di JOIN items i ON i.itemID = di.itemID WHERE i.libraryID = ?`,
    [libraryID],
  )) as Array<{ itemID: number }>;
  const collectionRows = (await Zotero.DB.queryAsync(
    `SELECT dc.collectionID FROM deletedCollections dc JOIN collections c ON c.collectionID = dc.collectionID WHERE c.libraryID = ?`,
    [libraryID],
  )) as Array<{ collectionID: number }>;

  let erasedItems = 0;
  let erasedCollections = 0;
  const failures: any[] = [];

  // Erase collections first so their child-object bookkeeping goes away with them.
  for (let i = 0; i < collectionRows.length; i += TX_CHUNK) {
    const batch = collectionRows.slice(i, i + TX_CHUNK);
    await Zotero.DB.executeTransaction(async () => {
      for (const row of batch) {
        try {
          const collection = await Zotero.Collections.getAsync(row.collectionID);
          if (!collection) continue;
          // erase({tx:false}) inside an open transaction (annotationsCrud pattern)
          await (collection as any).erase({ tx: false });
          erasedCollections++;
        } catch (e: any) {
          failures.push({ id: row.collectionID, type: "collection", error: e.message });
        }
      }
    });
  }

  for (let i = 0; i < itemRows.length; i += TX_CHUNK) {
    const batch = itemRows.slice(i, i + TX_CHUNK);
    await Zotero.DB.executeTransaction(async () => {
      for (const row of batch) {
        try {
          const item = await Zotero.Items.getAsync(row.itemID);
          if (!item) continue;
          await (item as any).erase({ tx: false });
          erasedItems++;
        } catch (e: any) {
          failures.push({ id: row.itemID, type: "item", error: e.message });
        }
      }
    });
  }

  return {
    success: failures.length === 0,
    erasedItems,
    erasedCollections,
    failed: failures.length,
    failures: failures.length > 0 ? failures : undefined,
    note: "Trash emptied permanently. This operation cannot be undone.",
  };
}

export default handlers;
