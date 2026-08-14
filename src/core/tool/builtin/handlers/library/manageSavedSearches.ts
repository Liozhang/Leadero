/**
 * `manage-saved-searches` handler — Zotero saved searches (smart collections)
 * CRUD + execution. Previously ZERO tool coverage: the Zotero.Searches
 * namespace was never referenced anywhere in the plugin.
 *
 * API notes (zotero-types):
 *   - create:  new Zotero.Search({ name, libraryID }) + addCondition(...) + saveTx()
 *   - list:    Zotero.Searches.getAllIDs(libraryID) → getAsync(ids)
 *   - run:     Zotero.Searches.getAsync(id) → search() → item ids
 *   - delete:  search.eraseTx()
 * Conditions use the same {condition, operator, value} syntax as
 * search-items keyword mode (joinMode supported via blockStart/blockEnd is
 * not exposed in v1 — AND semantics only).
 */

export interface SavedSearchCondition {
  condition: string;
  operator: string;
  value: string;
}

const handlers = {
  async manageSavedSearches(args: {
    action: "create" | "list" | "run" | "rename" | "delete";
    name?: string;
    newName?: string;
    conditions?: SavedSearchCondition[];
    searchId?: number;
    libraryID?: number;
  }): Promise<any> {
    const libraryID = args.libraryID ?? Zotero.Libraries.userLibraryID;
    switch (args.action) {
      case "create": {
        if (!args.name) throw new Error("name is required for action=create");
        if (!args.conditions?.length) throw new Error("conditions (non-empty) is required for action=create");
        const search = new (Zotero as any).Search({ name: args.name, libraryID });
        for (const c of args.conditions) {
          if (!c.condition || !c.operator) {
            throw new Error(`Invalid condition ${JSON.stringify(c)} — each needs condition, operator, value`);
          }
          search.addCondition(c.condition, c.operator, c.value ?? "");
        }
        await search.saveTx();
        return {
          id: search.id,
          name: search.name,
          conditionCount: args.conditions.length,
          success: true,
          note: "Saved search created. It now appears in the Zotero collections pane and can be run with action=run.",
        };
      }
      case "list": {
        const ids = await (Zotero as any).Searches.getAllIDs(libraryID);
        const searches = [];
        for (const id of ids) {
          const s = await (Zotero as any).Searches.getAsync(id);
          if (!s) continue;
          const conditions = s.getConditions?.() ?? {};
          searches.push({
            id: s.id,
            name: s.name,
            conditionCount: Object.keys(conditions).length,
          });
        }
        return { total: searches.length, searches };
      }
      case "run": {
        if (!args.searchId) throw new Error("searchId is required for action=run");
        const s = await (Zotero as any).Searches.getAsync(args.searchId);
        if (!s) throw new Error(`Saved search ${args.searchId} not found`);
        const itemIds: number[] = await s.search();
        // Surface titles for the first results so the agent can reason about them
        const items = [];
        for (const id of itemIds.slice(0, 20)) {
          const item = await Zotero.Items.getAsync(id);
          if (item && !item.isNote() && !item.isAttachment()) {
            items.push({
              id: item.id,
              title: item.getField("title") || `Item ${item.id}`,
              itemType: item.itemType,
            });
          }
        }
        return { searchId: args.searchId, name: s.name, total: itemIds.length, itemIds, preview: items };
      }
      case "rename": {
        if (!args.searchId) throw new Error("searchId is required for action=rename");
        if (!args.newName) throw new Error("newName is required for action=rename");
        const s = await (Zotero as any).Searches.getAsync(args.searchId);
        if (!s) throw new Error(`Saved search ${args.searchId} not found`);
        const oldName = s.name;
        s.name = args.newName;
        await s.saveTx();
        return { id: args.searchId, oldName, newName: args.newName, success: true };
      }
      case "delete": {
        if (!args.searchId) throw new Error("searchId is required for action=delete");
        const s = await (Zotero as any).Searches.getAsync(args.searchId);
        if (!s) throw new Error(`Saved search ${args.searchId} not found`);
        const name = s.name;
        await s.eraseTx();
        return { id: args.searchId, name, success: true, deleted: true };
      }
      default:
        throw new Error(
          `Unknown action "${args.action}". Use one of: create, list, run, rename, delete.`,
        );
    }
  },
};

export default handlers;
