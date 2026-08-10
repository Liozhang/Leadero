/**
 * Citation Advisor handler forwards.
 *
 * Thin wrappers around the lazily-imported CitationAdvisor module
 * (../../writing/CitationAdvisor). Kept separate from heavy handlers because:
 *  - They share a single dynamic import target.
 *  - CitationAdvisor is an async-loaded module; bundlers benefit from grouping.
 *
 * `findInlineCitations` is listed in TOOL_FEATURE_MAP under "embedding"
 * because it falls back to embedding-based similarity when no exact match is found.
 */

const handlers = {
  async suggestCitations(args: {
    text: string;
    maxSuggestions?: number;
  }): Promise<any> {
    const citationAdvisor = (await import("../../../../writing/CitationAdvisor")).default;
    return citationAdvisor.suggestCitations(args.text, args.maxSuggestions);
  },

  async checkCitations(args: {
    text: string;
    existingCitationIds: number[];
  }): Promise<any> {
    const citationAdvisor = (await import("../../../../writing/CitationAdvisor")).default;
    return citationAdvisor.checkCitations(args.text, args.existingCitationIds);
  },

  async findInlineCitations(args: {
    text: string;
    threshold?: number;
    maxPerParagraph?: number;
    collectionId?: number;
    style?: string;
  }): Promise<any> {
    const citationAdvisor = (await import("../../../../writing/CitationAdvisor")).default;
    return citationAdvisor.findInlineCitations(args.text, {
      threshold: args.threshold,
      maxPerParagraph: args.maxPerParagraph,
      collectionId: args.collectionId,
      style: args.style,
    });
  },
};

export default handlers;
