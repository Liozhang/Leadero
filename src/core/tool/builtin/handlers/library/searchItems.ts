/**
 * `search-items` handler — the unified LOCAL library search tool.
 *
 * One tool, six query shapes (routed by mode/params), replacing the former
 * fragmented search surface:
 *   - search-library          → keyword mode (Zotero.Search + conditions)
 *   - semantic-search-library → semantic mode (embedding similarity)
 *   - hybrid                  → keyword + semantic fused via Weighted RRF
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
import { weightedRRF, type FusionChannel } from "../../../../search/rrf-fusion";

export interface SearchItemsArgs {
  query?: string;
  mode?: "keyword" | "semantic" | "hybrid" | "list";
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
  keywordWeight?: number;
  semanticWeight?: number;
}

const handlers = {
  async searchItems(args: SearchItemsArgs): Promise<any> {
    if (args.missingPdfOnly) {
      return (itemsHandlers as any).listMissingPdfs({
        collectionId: args.collectionId,
        fromYear: args.fromYear,
        toYear: args.toYear,
        itemType: args.itemType,
        maxResults: args.limit,
      });
    }

    //    (absorbs rank-items-by-relevance)
    if (args.itemIds?.length && args.query) {
      return (researchHandlers as any).sortItemsByRelevance({
        question: args.query,
        itemIds: args.itemIds,
        topK: args.limit,
      });
    }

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

    //    hybrid = keyword + semantic fusion via Weighted RRF.
    //    keyword leg over-fetches (×2) to compensate for post-filter attrition.
    if (args.mode === "hybrid") {
      if (!args.query) throw new Error("query is required for mode=hybrid");

      const keywordLimit = Math.min((args.limit ?? 10) * 2, 50);
      const semanticTopK = args.limit ?? 10;
      const semanticThreshold = args.threshold ?? 0.7;
      const semanticScope = args.scope ?? "metadata";

      const [keywordResult, semanticResult] = await Promise.allSettled([
        (itemsHandlers as any).searchLibrary({
          query: args.query,
          maxResults: keywordLimit,
          conditions: buildConditions(args),
        }),
        (semanticHandlers as any).semanticSearchLibrary({
          query: args.query,
          scope: semanticScope,
          sectionCategory: args.sectionCategory,
          topK: semanticTopK,
          threshold: semanticThreshold,
          collectionId: args.collectionId,
        }),
      ]);

      const keywordFailed = keywordResult.status === "rejected";
      const semanticFailed = semanticResult.status === "rejected";

      if (keywordFailed && semanticFailed) {
        throw new Error(
          `hybrid search: both channels failed — keyword: ${(keywordResult as any).reason?.message}, semantic: ${(semanticResult as any).reason?.message}`,
        );
      }

      const channels: FusionChannel<number>[] = [];

      if (keywordResult.status === "fulfilled") {
        const kwItems = (keywordResult.value as any).items ?? [];
        channels.push({
          label: "keyword",
          results: kwItems.map((item: any, idx: number) => ({
            id: item.id,
            rank: idx + 1,
          })),
          weight: args.keywordWeight ?? 0.5,
        });
      }

      if (semanticResult.status === "fulfilled") {
        const semResults = (semanticResult.value as any).results ?? [];
        // fulltext scope returns indexed=false when the index is missing —
        // treat that as an empty channel rather than a hard failure.
        const effectiveResults =
          (semanticResult.value as any).indexed === false ? [] : semResults;

        channels.push({
          label: "semantic",
          results: effectiveResults.map((r: any, idx: number) => ({
            id: r.id,
            rank: idx + 1,
          })),
          weight: args.semanticWeight ?? 1.0,
        });

        if ((semanticResult.value as any).indexed === false) {
          return {
            ...(semanticResult.value as any),
            degraded: true,
            failedChannel: keywordFailed ? "keyword" : undefined,
            fusedBy: "rrf",
            channels: channels.map((c) => ({
              label: c.label,
              weight: c.weight,
              hitCount: c.results.length,
            })),
          };
        }
      }

      const fused = weightedRRF(channels, 60);

      // Merge keyword metadata back in (semantic side already has title/etc.)
      const kwMeta = new Map<number, any>();
      if (keywordResult.status === "fulfilled") {
        for (const item of (keywordResult.value as any).items ?? []) {
          kwMeta.set(item.id, item);
        }
      }

      const merged = Array.from(fused.entries())
        .sort((a, b) => b[1].score - a[1].score)
        .slice(0, args.limit ?? 10)
        .map(([id, { score, sources }]) => {
          const base = kwMeta.get(id) ?? (semanticResult as any).value?.results?.find((r: any) => r.id === id);
          return {
            id,
            score,
            sources,
            title: base?.title,
            firstCreator: base?.firstCreator,
            date: base?.date,
            type: base?.type ?? base?.itemType,
            similarity: base?.similarity,
          };
        });

      return {
        mode: "hybrid",
        total: fused.size,
        returned: merged.length,
        results: merged,
        degraded: keywordFailed || semanticFailed ? true : undefined,
        failedChannel: keywordFailed
          ? "keyword"
          : semanticFailed
            ? "semantic"
            : undefined,
        fusedBy: "rrf",
        channels: channels.map((c) => ({
          label: c.label,
          weight: c.weight,
          hitCount: c.results.length,
        })),
      };
    }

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
    return (itemsHandlers as any).searchLibrary({
      query: args.query,
      maxResults: args.limit,
      conditions: buildConditions(args),
    });
  },
};

/** Build Zotero search conditions with optional collection scope. */
function buildConditions(
  args: SearchItemsArgs,
): Array<{ condition: string; operator: string; value: string }> {
  const conditions = [...(args.conditions || [])];
  if (args.collectionId !== undefined) {
    conditions.push({
      condition: "collectionID",
      operator: "is",
      value: String(args.collectionId),
    });
  }
  return conditions;
}

export default handlers;
