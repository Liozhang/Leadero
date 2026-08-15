/**
 * `search-items` handler — the unified LOCAL library search tool.
 *
 * One tool, five query shapes (routed by mode/params), replacing the former
 * fragmented search surface:
 *   - search-library          → keyword mode (Zotero.Search + conditions)
 *   - semantic-search-library → semantic mode (embedding similarity)
 *   - rank-items-by-relevance → semantic mode + itemIds (re-rank a given set)
 *   - list-library-items      → list mode (enumerate IDs)
 *   - list-missing-pdfs       → missingPdfOnly diagnostic filter
 *
 * Mode-aware provider routing: ToolManager only switches to the embedding
 * provider for the semantic/rank paths (see the special case at the
 * TOOL_FEATURE_MAP lookup); keyword/list/missingPdf paths stay on "chat".
 */

import itemsHandlers from "../items";
import semanticHandlers from "../semantic";
import researchHandlers from "../research";

export interface SearchItemsArgs {
  query?: string;
  mode?: "keyword" | "semantic" | "list";
  conditions?: Array<{ condition: string; operator: string; value: string }>;
  scope?: "metadata" | "fulltext";
  sectionCategory?: string;
  threshold?: number;
  itemIds?: number[];
  collectionId?: number;
  libraryID?: number;
  itemType?: string;
  missingPdfOnly?: boolean;
  fromYear?: number;
  toYear?: number;
  limit?: number;
}

const handlers = {
  async searchItems(args: SearchItemsArgs): Promise<any> {
    // 1. Diagnostic filter: items without a PDF (collection/year-scoped)
    if (args.missingPdfOnly) {
      return (itemsHandlers as any).listMissingPdfs({
        collectionId: args.collectionId,
        fromYear: args.fromYear,
        toYear: args.toYear,
        itemType: args.itemType,
        maxResults: args.limit,
      });
    }

    // 2. Rank path: re-rank a GIVEN set of items by query relevance
    //    (absorbs rank-items-by-relevance)
    if (args.itemIds?.length && args.query) {
      return (researchHandlers as any).sortItemsByRelevance({
        question: args.query,
        itemIds: args.itemIds,
        topK: args.limit,
      });
    }

    // 3. Semantic mode: embedding similarity over metadata or fulltext index
    //    (absorbs semantic-search-library) — checked before the implicit-list
    //    rule so that mode=semantic without a query hits the validation error
    //    instead of silently enumerating
    if (args.mode === "semantic") {
      if (!args.query) throw new Error("query is required for mode=semantic");
      return (semanticHandlers as any).semanticSearchLibrary({
        query: args.query,
        scope: args.scope,
        sectionCategory: args.sectionCategory,
        topK: args.limit,
        threshold: args.threshold,
        collectionId: args.collectionId,
      });
    }

    // 4. List mode: enumerate item IDs (absorbs list-library-items).
    //    Explicit mode=list, or implicit when nothing searchable was given.
    if (args.mode === "list" || (!args.mode && !args.query && !args.itemIds?.length)) {
      if (args.query) {
        throw new Error("mode=list cannot take a query — use keyword mode instead");
      }
      return (itemsHandlers as any).listAllItems({
        libraryID: args.libraryID,
        itemType: args.itemType,
      });
    }

    // 5. Default: keyword search (absorbs search-library)
    if (!args.query) {
      throw new Error(
        "query is required for keyword mode (or pass mode=list to enumerate, " +
          "or itemIds + query to re-rank a set)",
      );
    }
    // collectionId scopes the keyword search too (it was previously forwarded
    // only by the semantic/missingPdfOnly paths and silently dropped here).
    // Condition name must be `collectionID` (accepts the numeric ID and
    // resolves it at addCondition time, search.js:378) — the `collection`
    // condition expects a collection KEY, so a numeric ID makes the whole
    // search return zero results.
    const conditions = [...(args.conditions || [])];
    if (args.collectionId !== undefined) {
      conditions.push({
        condition: "collectionID",
        operator: "is",
        value: String(args.collectionId),
      });
    }
    return (itemsHandlers as any).searchLibrary({
      query: args.query,
      maxResults: args.limit,
      conditions,
    });
  },
};

export default handlers;
