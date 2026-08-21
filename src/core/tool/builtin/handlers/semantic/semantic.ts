/** semantic search tool handlers — library-wide embedding search. */

import SemanticSearch from "../../../../search/SemanticSearch";
import { showProgressNotification } from "../../../../tracking/NotificationHelper";

export interface SemanticSearchLibraryResult {
  scope: "metadata" | "fulltext";
  total: number;
  results: Array<{
    id: number;
    title?: string;
    type?: string;
    similarity: number;
    section?: string;
    sectionName?: string;
    snippet?: string;
    parseMethod?: string;
  }>;
  /** Only present for scope=fulltext. False when the index has not been
   *  built for the current embedding model — agents should surface the
   *  hint and not interpret total=0 as "no relevant papers". */
  indexed?: boolean;
  /** Actionable guidance when indexed=false or when no results returned */
  hint?: string;
  /** Populated when the call hit a non-recoverable error */
  error?: string;
}

const handlers = {
  /**
   * semantic-search-library: semantic search across the entire Zotero
   * library (all collections), based on embedding similarity rather than
   * keywords.
   *
   * scope=metadata searches title + abstract (fast, uses the existing
   * leadero_embeddings index). scope=fulltext walks the in-memory
   * PDF-chunk VectorIndex and can match methodology or technical details
   * that the abstract does not mention.
   */
  async semanticSearchLibrary(args: {
    query: string;
    scope?: "metadata" | "fulltext";
    sectionCategory?: string;
    topK?: number;
    threshold?: number;
    collectionId?: number;
  }): Promise<SemanticSearchLibraryResult> {
    const {
      query,
      scope = "metadata",
      sectionCategory = "any",
      topK = 10,
      threshold = 0.7,
      collectionId,
    } = args;

    if (!query || !query.trim()) {
      return {
        success: false,
        error: "query is required",
        scope,
        total: 0,
        results: [],
      } as any;
    }

    if (scope === "fulltext") {
      try {
        const results = await SemanticSearch.searchFullText(query, {
          threshold,
          limit: topK,
          sectionCategory,
        });
        return {
          scope: "fulltext",
          total: results.length,
          indexed: true,
          results: results.map((r) => ({
            id: r.itemID,
            title: r.title,
            type: r.type,
            similarity: Number(r.similarity.toFixed(4)),
            section: r.sectionCategory,
            sectionName: r.sectionName,
            snippet: r.snippet,
            parseMethod: r.parseMethod,
          })),
        };
      } catch (e: any) {
        // SemanticSearch.searchFullText throws a typed error when the
        // full-text index has never been built for the current embedding
        // model. Surface it as indexed=false so the agent tells the user
        // to run "Build Full-Text Index" rather than reporting "no
        // relevant papers".
        if (e?.code === "PDF_CHUNKS_NOT_INDEXED") {
          try { showProgressNotification("Leadero", "PDF 内容尚未建立索引，语义搜索不可用"); } catch (e) {             Zotero.debug("[Leadero] src\core\tool\builtin\handlers\semantic\semantic: " + e);  /* ignore */ }
          return {
            scope: "fulltext",
            total: 0,
            results: [],
            indexed: false,
            hint:
              "No full-text chunks indexed for the current embedding model. " +
              "Open the semantic search panel and run 'Build Full-Text Index' first.",
          };
        }
        throw e;
      }
    }

    // metadata scope — title + abstract embeddings
    const results = await SemanticSearch.searchByQuery(query, {
      threshold,
      limit: topK,
      ...(collectionId != null ? { collectionID: collectionId } : {}),
    });
    return {
      scope: "metadata",
      total: results.length,
      results: results.map((r) => ({
        id: r.itemID,
        title: r.title,
        type: r.type,
        similarity: Number(r.similarity.toFixed(4)),
      })),
    };
  },
};

export default handlers;
