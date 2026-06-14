/** semantic search skill handlers — library-wide embedding search. */

import SemanticSearch from "../../../search/SemanticSearch";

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
  }): Promise<any> {
    const {
      query,
      scope = "metadata",
      sectionCategory = "any",
      topK = 10,
      threshold = 0.7,
    } = args;

    if (!query || !query.trim()) {
      return { error: "query is required", total: 0, results: [] };
    }

    if (scope === "fulltext") {
      const results = await SemanticSearch.searchFullText(query, {
        threshold,
        limit: topK,
        sectionCategory,
      });
      return {
        scope: "fulltext",
        total: results.length,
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
    }

    // metadata scope — title + abstract embeddings
    const results = await SemanticSearch.searchByQuery(query, {
      threshold,
      limit: topK,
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
