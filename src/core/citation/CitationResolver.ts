/**
 * CitationResolver — Core citation resolution engine.
 *
 * Resolves citation relationships for Zotero items using three data sources:
 * 1. PDF reference extraction (local, always available)
 * 2. Semantic Scholar API (external, requires network + DOI)
 * 3. Crossref API (fallback for missing S2 data)
 *
 * Stores resolved relations via RelationManager as leadero:cites / leadero:cited-by.
 */

import { extractReferences, scanFullTextSupplementary, type ExtractedReference } from "../skill/builtin/atomic/reference-extractor";
import { analyzePdf } from "../pdf/PdfAnalyzerPipeline";
import doiIndex from "./DOIIndex";
import relationManager, { RelationType } from "../relations/RelationManager";
import { getPrefDynamic } from "../../utils/prefs";
import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";
import pendingRefStore from "./PendingRefStore";

// ── Types ──────────────────────────────────────────────────────────

export interface ResolvedCitation {
  /** The citing item's Zotero itemId */
  sourceItemId: number;
  /** The cited item's Zotero itemId (null if not in local library) */
  targetItemId: number | null;
  /** Raw reference text */
  referenceText: string;
  /** DOI extracted from reference */
  doi?: string;
  /** Title extracted from reference */
  title?: string;
  /** Match confidence (0-1) */
  confidence: number;
  /** Source of the resolution */
  source: "pdf-extraction" | "semantic-scholar" | "crossref";
}

export interface ResolutionSummary {
  totalReferences: number;
  resolvedLocal: number;
  resolvedRemote: number;
  unresolved: number;
  relationsCreated: number;
  storedPending: number;
}

// ── S2 API Helpers ─────────────────────────────────────────────────

interface S2Paper {
  paperId: string;
  title: string;
  year?: number;
  externalIds?: { DOI?: string };
  citationCount?: number;
}

async function s2Get(
  path: string,
  params: Record<string, string> = {},
): Promise<any> {
  const url = new URL(`https://api.semanticscholar.org/graph/v1${path}`);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...LEADERO_HTTP_HEADERS,
  };
  const ssKey = getPrefDynamic("apis.semanticScholar.apiKey") as string;
  if (ssKey) headers["x-api-key"] = ssKey;

  const resp = await Zotero.HTTP.request("GET", url.toString(), {
    headers,
    timeout: 30000,
    errorDelayMax: 0,
  } as any);

  if (resp.status === 429 || resp.status >= 500) return null;
  if (resp.status !== 200) return null;

  return JSON.parse(resp.responseText ?? "");
}

// ── Resolution ─────────────────────────────────────────────────────

class CitationResolver {
  private resolving = new Set<number>();

  /**
   * Resolve citations for a paper from all available sources.
   *
   * Order: PDF extraction first (creates local relations), then S2 API
   * (supplements with citation counts + missing references).
   */
  async resolve(itemId: number, force = false): Promise<ResolutionSummary> {
    if (this.resolving.has(itemId)) {
      return { totalReferences: 0, resolvedLocal: 0, resolvedRemote: 0, unresolved: 0, relationsCreated: 0, storedPending: 0 };
    }
    this.resolving.add(itemId);

    try {
      // Ensure DOI index is built
      if (!doiIndex.isBuilt()) {
        await doiIndex.build();
      }

      const item = Zotero.Items.get(itemId);
      if (!item) return { totalReferences: 0, resolvedLocal: 0, resolvedRemote: 0, unresolved: 0, relationsCreated: 0, storedPending: 0 };

      let totalRefs = 0;
      let resolvedLocal = 0;
      let resolvedRemote = 0;
      let unresolved = 0;
      let relationsCreated = 0;
      let storedPending = 0;

      // ── Step 1: Resolve from PDF ──
      const pdfResult = await this.resolveFromPDF(itemId, force);
      totalRefs += pdfResult.totalReferences;
      resolvedLocal += pdfResult.resolvedLocal;
      relationsCreated += pdfResult.relationsCreated;
      storedPending += pdfResult.storedPending;

      // ── Step 2: Resolve from Semantic Scholar ──
      const doi = (item.getField("DOI") || "").trim();
      if (doi) {
        const s2Result = await this.resolveFromS2(itemId, doi);
        totalRefs += s2Result.totalReferences;
        resolvedLocal += s2Result.resolvedLocal;
        resolvedRemote += s2Result.resolvedRemote;
        relationsCreated += s2Result.relationsCreated;
        storedPending += s2Result.storedPending;
      }

      unresolved = totalRefs - resolvedLocal - resolvedRemote;

      return { totalReferences: totalRefs, resolvedLocal, resolvedRemote, unresolved, relationsCreated, storedPending };
    } finally {
      this.resolving.delete(itemId);
    }
  }

  /**
   * Extract references from a PDF without creating relations.
   * Returns the extracted references and the full text used.
   */
  async extractReferencesFromPDF(itemId: number): Promise<{ references: ExtractedReference[]; fullText: string }> {
    // Try position-aware extraction first
    try {
      const { extractPositionalReferences } = await import("../pdf/ReferenceExtractor");
      const result = await extractPositionalReferences(itemId);
      if (result.references.length > 0) {
        const references: ExtractedReference[] = result.references.map(r => ({
          text: r.text,
          doi: r.doi,
          arxivId: r.arxivId,
          url: r.url,
          title: r.title,
          authors: r.authors,
          year: r.year,
          source: r.source,
          index: r.index,
        }));
        // Also fetch full PDF text for supplementary scanning
        let fullText = references.map(r => r.text).join("\n");
        try {
          const analysis = await analyzePdf(itemId);
          const pdfFullText = analysis.filteredMarkdown || analysis.filteredText;
          if (pdfFullText && pdfFullText.length > fullText.length) {
            fullText = pdfFullText;
          }
        } catch { /* keep reference-only text */ }
        return { references, fullText };
      }
    } catch { /* fallback */ }

    const analysis = await analyzePdf(itemId);
    const fullText = analysis.filteredMarkdown || analysis.filteredText;
    if (!fullText || fullText.length < 100) {
      return { references: [], fullText: "" };
    }
    const references = extractReferences(fullText);
    return { references, fullText };
  }

  /**
   * Resolve citations from PDF: extract references, match to local items,
   * create leadero:cites relations.
   */
  async resolveFromPDF(itemId: number, force = false): Promise<ResolutionSummary> {
    try {
      // Skip if relations already exist (unless force re-resolve)
      if (!force) {
        const existing = await relationManager.getRelationsByType(itemId, RelationType.LEADERO_CITES);
        if (existing.size > 0) {
          return { totalReferences: existing.size, resolvedLocal: existing.size, resolvedRemote: 0, unresolved: 0, relationsCreated: 0, storedPending: 0 };
        }
      }

      const { references, fullText } = await this.extractReferencesFromPDF(itemId);
      if (references.length === 0 && !fullText) {
        return { totalReferences: 0, resolvedLocal: 0, resolvedRemote: 0, unresolved: 0, relationsCreated: 0, storedPending: 0 };
      }

      // Supplementary full-text scan for DOIs, arXiv URLs, mid-paper bibliography sections
      const knownDois = new Set(references.filter(r => r.doi).map(r => r.doi!.toLowerCase()));
      const supplementary = fullText ? scanFullTextSupplementary(fullText, knownDois) : [];
      const allRefs = [...references, ...supplementary];
      if (allRefs.length === 0) {
        return { totalReferences: 0, resolvedLocal: 0, resolvedRemote: 0, unresolved: 0, relationsCreated: 0, storedPending: 0 };
      }

      let resolvedLocal = 0;
      let relationsCreated = 0;
      let storedPending = 0;
      const maxBatch = 100; // Safety limit
      const unmatchedRefs: typeof allRefs = [];

      for (const ref of allRefs.slice(0, maxBatch)) {
        const match = this.matchReferenceLocally(ref);
        if (match) {
          resolvedLocal++;
          const success = await relationManager.addRelation(
            itemId,
            match.itemId,
            RelationType.LEADERO_CITES,
            { confidence: match.confidence, source: "ai", reason: "PDF reference extraction" },
          );
          if (success) {
            // Also add reverse relation on the cited item
            await relationManager.addRelation(
              match.itemId,
              itemId,
              RelationType.LEADERO_CITED_BY,
              { confidence: match.confidence, source: "ai", reason: "PDF reference extraction (reverse)" },
            );
            relationsCreated += 2;
          }
        } else {
          unmatchedRefs.push(ref);
        }
      }

      // Store unmatched references for later matching when items are added
      if (unmatchedRefs.length > 0) {
        storedPending = await pendingRefStore.batchInsert(itemId, unmatchedRefs, "pdf");
      }

      return {
        totalReferences: Math.min(allRefs.length, maxBatch),
        resolvedLocal,
        resolvedRemote: 0,
        unresolved: Math.min(references.length, maxBatch) - resolvedLocal,
        relationsCreated,
        storedPending,
      };
    } catch {
      return { totalReferences: 0, resolvedLocal: 0, resolvedRemote: 0, unresolved: 0, relationsCreated: 0, storedPending: 0 };
    }
  }

  /**
   * Resolve citations and references from Semantic Scholar.
   * Gets both: papers this paper cites (references) and papers citing this paper (citations).
   */
  async resolveFromS2(itemId: number, doi: string): Promise<ResolutionSummary & { resolvedRemote: number }> {
    let resolvedLocal = 0;
    let resolvedRemote = 0;
    let relationsCreated = 0;
    let storedPending = 0;
    const unmatchedS2: Array<{ doi?: string; title?: string; year?: string; text: string }> = [];

    // Get references (papers this paper cites)
    const refs = await s2Get(`/paper/DOI:${encodeURIComponent(doi)}/references`, {
      limit: "100",
      fields: "title,year,externalIds,citationCount",
    });

    if (refs?.data) {
      for (const entry of refs.data) {
        const cited = entry.citedPaper as S2Paper | undefined;
        if (!cited) continue;
        const s2Doi = cited.externalIds?.DOI;
        const matched = s2Doi ? doiIndex.findByDOI(s2Doi) : null;

        if (matched) {
          resolvedLocal++;
          const ok = await relationManager.addRelation(itemId, matched, RelationType.LEADERO_CITES,
            { confidence: 0.9, source: "ai", reason: "Semantic Scholar references" });
          if (ok) {
            await relationManager.addRelation(matched, itemId, RelationType.LEADERO_CITED_BY,
              { confidence: 0.9, source: "ai", reason: "Semantic Scholar references (reverse)" });
            relationsCreated += 2;
          }
        } else {
          resolvedRemote++;
          unmatchedS2.push({
            doi: s2Doi || undefined,
            title: cited.title,
            year: cited.year?.toString(),
            text: cited.title || "",
          });
        }
      }
    }

    // Get citations (papers citing this paper)
    const cites = await s2Get(`/paper/DOI:${encodeURIComponent(doi)}/citations`, {
      limit: "100",
      fields: "title,year,externalIds,citationCount",
    });

    if (cites?.data) {
      for (const entry of cites.data) {
        const citing = entry.citingPaper as S2Paper | undefined;
        if (!citing) continue;
        const s2Doi = citing.externalIds?.DOI;
        const matched = s2Doi ? doiIndex.findByDOI(s2Doi) : null;

        if (matched) {
          resolvedLocal++;
          const ok = await relationManager.addRelation(matched, itemId, RelationType.LEADERO_CITES,
            { confidence: 0.9, source: "ai", reason: "Semantic Scholar citations" });
          if (ok) {
            await relationManager.addRelation(itemId, matched, RelationType.LEADERO_CITED_BY,
              { confidence: 0.9, source: "ai", reason: "Semantic Scholar citations (reverse)" });
            relationsCreated += 2;
          }
        } else {
          resolvedRemote++;
          unmatchedS2.push({
            doi: s2Doi || undefined,
            title: citing.title,
            year: citing.year?.toString(),
            text: citing.title || "",
          });
        }
      }
    }

    // Store unmatched S2 references
    if (unmatchedS2.length > 0) {
      storedPending = await pendingRefStore.batchInsert(itemId, unmatchedS2, "s2");
    }

    const totalReferences = (refs?.data?.length || 0) + (cites?.data?.length || 0);
    return {
      totalReferences,
      resolvedLocal,
      resolvedRemote,
      unresolved: totalReferences - resolvedLocal - resolvedRemote,
      relationsCreated,
      storedPending,
    };
  }

  /**
   * Match an extracted reference to a local Zotero item.
   * Priority: DOI exact match → arXiv exact match → Title exact match → Title fuzzy match.
   */
  matchReferenceLocally(ref: ExtractedReference): { itemId: number; confidence: number } | null {
    // 1. Try DOI exact match
    if (ref.doi) {
      const itemId = doiIndex.findByDOI(ref.doi);
      if (itemId) return { itemId, confidence: 1.0 };
    }

    // 2. Try arXiv exact match
    if (ref.arxivId) {
      const itemId = doiIndex.findByArxiv(ref.arxivId);
      if (itemId) return { itemId, confidence: 0.9 };
    }

    // 3. Try title exact match
    if (ref.title) {
      const itemId = doiIndex.findByTitle(ref.title);
      if (itemId) return { itemId, confidence: 0.95 };
    }

    // 3. Try title fuzzy match
    if (ref.title) {
      const result = doiIndex.findFuzzyByTitle(ref.title, 0.6);
      if (result) return { itemId: result.itemId, confidence: result.score * 0.8 };
    }

    return null;
  }
}

export default new CitationResolver();