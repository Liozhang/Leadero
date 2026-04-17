/**
 * Paper Scorer Atomic Capability
 *
 * Score papers based on various quality and relevance signals.
 * Supports both heuristic scoring and AI-based scoring.
 *
 * Architecture: Atomic Capability → Used by skill handlers
 */

export type ScoreDimension = "overall" | "relevance" | "quality" | "impact" | "novelty";

export interface PaperScore {
  /** Item ID */
  itemId: number;
  /** Overall score 0-100 */
  overall: number;
  /** Dimension-specific scores 0-100 */
  dimensions: Partial<Record<ScoreDimension, number>>;
  /** Breakdown of factors that contributed to score */
  factors: ScoreFactor[];
  /** Scoring method used */
  method: "heuristic" | "ai";
}

export interface ScoreFactor {
  name: string;
  score: number; // 0-100
  weight: number; // 0-1
  contribution: number; // score * weight
  note?: string;
}

/**
 * Calculate a heuristic quality score based on available metadata.
 *
 * Factors (weighted):
 * - Citation count (S2) 20% - log-scale normalization
 * - Recency 15% - newer papers score higher
 * - Venue type 15% - journal vs conference vs preprint
 * - Abstract detail 10% - longer abstract correlates with thoroughness
 * - Open Access 10% - OA papers have higher visibility
 * - Journal Impact (OpenAlex) 30% - journal total citations as impact proxy
 */
// Unified paper metadata cache (DOI → metadata)
const paperMetaCache = new Map<string, PaperMetaCache>();
const PAPER_META_CACHE_TTL = 10 * 60 * 1000; // 10 minutes

interface PaperMetaCache {
  s2CitationCount: number;
  s2OpenAccess: boolean;
  oaJournalCitations: number;
  timestamp: number;
}

export async function heuristicScorePaper(
  itemId: number
): Promise<PaperScore> {
  const item = await Zotero.Items.getAsync(itemId);
  if (!item) {
    throw new Error(`Item ${itemId} not found`);
  }

  const factors: ScoreFactor[] = [];
  const doi = item.getField("DOI") || "";

  // Fetch metadata from APIs (cached)
  let meta: PaperMetaCache = { s2CitationCount: 0, s2OpenAccess: false, oaJournalCitations: 0, timestamp: 0 };
  if (doi) {
    const cached = paperMetaCache.get(doi);
    if (cached && Date.now() - cached.timestamp < PAPER_META_CACHE_TTL) {
      meta = cached;
    } else {
      meta = await fetchPaperMetadata(doi);
      paperMetaCache.set(doi, meta);
    }
  }

  // Factor 1: Citation count (Semantic Scholar, log scale)
  const citationScore = meta.s2CitationCount > 0
    ? Math.min(100, Math.log10(meta.s2CitationCount + 1) * 25)
    : 0;
  factors.push({
    name: "Citation Count",
    score: citationScore,
    weight: 0.20,
    contribution: citationScore * 0.20,
    note: `${meta.s2CitationCount} citations`,
  });

  // Factor 2: Recency
  const dateStr = item.getField("date") || "";
  const year = parseInt(dateStr.match(/\d{4}/)?.[0] || "1900");
  const currentYear = new Date().getFullYear();
  const age = currentYear - year;
  const recencyScore = age <= 0 ? 100 : Math.max(0, 100 - age * 10);
  factors.push({
    name: "Recency",
    score: recencyScore,
    weight: 0.15,
    contribution: recencyScore * 0.15,
    note: `Published ${age} years ago`,
  });

  // Factor 3: Venue type
  const itemType = item.itemType;
  let venueScore = 50;
  if (itemType === "journalArticle") venueScore = 80;
  else if (itemType === "conferencePaper") venueScore = 75;
  else if (itemType === "preprint") venueScore = 40;
  else if (itemType === "book") venueScore = 85;
  factors.push({
    name: "Venue Type",
    score: venueScore,
    weight: 0.15,
    contribution: venueScore * 0.15,
    note: itemType,
  });

  // Factor 4: Abstract detail
  const abstract = item.getField("abstractNote") || "";
  const abstractScore = Math.min(100, abstract.length / 3);
  factors.push({
    name: "Abstract Detail",
    score: abstractScore,
    weight: 0.10,
    contribution: abstractScore * 0.10,
    note: `${abstract.length} chars`,
  });

  // Factor 5: Open Access
  const oaScore = meta.s2OpenAccess ? 100 : 0;
  factors.push({
    name: "Open Access",
    score: oaScore,
    weight: 0.10,
    contribution: oaScore * 0.10,
    note: meta.s2OpenAccess ? "Open access" : "Paywalled",
  });

  // Factor 6: Journal Impact (OpenAlex journal total citations, log scale)
  let journalImpactScore: number;
  if (meta.oaJournalCitations > 0) {
    journalImpactScore = Math.min(100, Math.log10(meta.oaJournalCitations + 1) * 12);
  } else {
    // No OpenAlex data: fall back to venue type score
    journalImpactScore = venueScore;
  }
  factors.push({
    name: "Journal Impact",
    score: journalImpactScore,
    weight: 0.30,
    contribution: journalImpactScore * 0.30,
    note: meta.oaJournalCitations > 0 ? `${meta.oaJournalCitations} journal citations` : "Fallback to venue type",
  });

  // Calculate weighted overall score
  const overall = factors.reduce((sum, f) => sum + f.contribution, 0);

  return {
    itemId,
    overall: Math.round(overall),
    dimensions: {
      impact: Math.round(citationScore),
      quality: Math.round(journalImpactScore),
      novelty: Math.round(recencyScore),
    },
    factors,
    method: "heuristic",
  };
}

/**
 * Fetch paper metadata from Semantic Scholar and OpenAlex APIs.
 * Returns unified cache object.
 */
async function fetchPaperMetadata(doi: string): Promise<PaperMetaCache> {
  const result: PaperMetaCache = { s2CitationCount: 0, s2OpenAccess: false, oaJournalCitations: 0, timestamp: Date.now() };

  // Semantic Scholar: citation count + open access
  try {
    const s2Url = `https://api.semanticscholar.org/graph/v1/paper/DOI:${encodeURIComponent(doi)}?fields=citationCount,openAccessPdf`;
    const s2Resp = await Zotero.HTTP.request("GET", s2Url, {
      headers: {
        Accept: "application/json",
        "X-Plugin-Name": "leadero",
        "X-Leadero-Version": "0.1.0",
        "X-Addon-ID": "leadero@leadero.dev",
      },
    } as any);
    if (s2Resp.status < 400) {
      const s2Data = JSON.parse(s2Resp.responseText);
      result.s2CitationCount = s2Data.citationCount || 0;
      result.s2OpenAccess = !!s2Data.openAccessPdf;
    }
  } catch {
    // S2 data optional
  }

  // OpenAlex: journal total citations as impact proxy
  try {
    const { getPrefDynamic } = await import("../../../../utils/prefs");
    const oaEmail = getPrefDynamic("apis.openalex.apiKey") as string;
    const oaHeaders: Record<string, string> = {
      Accept: "application/json",
      "X-Plugin-Name": "leadero",
      "X-Leadero-Version": "0.1.0",
      "X-Addon-ID": "leadero@leadero.dev",
    };
    if (oaEmail) {
      oaHeaders["mailto"] = oaEmail; // OpenAlex polite pool
    }
    const oaUrl = `https://api.openalex.org/works/doi:${encodeURIComponent(doi)}?select=primary_location.source.cited_by_count`;
    const oaResp = await Zotero.HTTP.request("GET", oaUrl, {
      headers: oaHeaders,
    } as any);
    if (oaResp.status < 400) {
      const oaData = JSON.parse(oaResp.responseText);
      result.oaJournalCitations = oaData?.primary_location?.source?.cited_by_count || 0;
    }
  } catch {
    // OpenAlex data optional
  }

  return result;
}

/**
 * AI-based paper scoring using a language model.
 *
 * Asks the AI to rate the paper on multiple dimensions.
 * More accurate but costs API calls.
 *
 * @param itemId - Paper to score
 * @param dimensions - Which scoring dimensions to evaluate
 * @param model - AI model to use (vision-capable recommended for figure analysis)
 * @returns AI-generated scores with reasoning
 */
export async function aiScorePaper(
  itemId: number,
  dimensions: ScoreDimension[] = ["overall", "quality", "impact", "novelty"],
  model?: string
): Promise<PaperScore> {
  const item = await Zotero.Items.getAsync(itemId);
  if (!item) {
    throw new Error(`Item ${itemId} not found`);
  }

  // Get paper content
  const title = item.getField("title") || "";
  const abstract = item.getField("abstractNote") || "";
  const authors = item.getField("firstCreator") || "";
  const date = item.getField("date") || "";
  const itemType = item.itemType;

  // Extract text from first few pages
  const { extractPdfTextByPage } = await import("./pdf-text-extractor");
  const pdfResult = await extractPdfTextByPage(itemId, 5); // First 5 pages only for scoring
  const paperExcerpt = pdfResult.success
    ? pdfResult.pages.map(p => p.text).join("\n\n").slice(0, 8000)
    : "";

  const prompt = `You are an expert academic paper reviewer.

Rate the following paper on a scale of 0-100 for each dimension:

${dimensions.map(d => `- ${d}`).join("\n")}

Paper Information:
- Title: ${title}
- Authors: ${authors}
- Date: ${date}
- Type: ${itemType}
- Abstract: ${abstract}

${paperExcerpt ? `\nPaper Excerpt (first ${Math.ceil(paperExcerpt.length / 500)} paragraphs):\n${paperExcerpt}` : ""}

Consider:
- Methodological rigor and clarity
- Significance of findings
- Novelty and originality
- Quality of presentation
- Potential impact on the field

Output JSON format:
{
  "overall": 0-100,
  "quality": 0-100,
  "impact": 0-100,
  "novelty": 0-100,
  "reasoning": "Brief explanation of scores"
}`;

  try {
    const { default: modelRouter } = await import("../../../ai/ModelRouter");
    const provider = modelRouter.resolve("bg.paper-scorer");

    if (!provider) {
      throw new Error("No AI provider configured");
    }

    const result = await provider.execute({
      messages: [{ role: "system", content: prompt }],
      model,
      maxTokens: 500,
    });

    // Parse JSON from response
    const jsonMatch = result.content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("Failed to parse AI response");
    }

    const scores = JSON.parse(jsonMatch[0]);

    // Build factors from AI reasoning
    const factors: ScoreFactor[] = [
      {
        name: "AI Assessment",
        score: scores.overall || 50,
        weight: 1,
        contribution: scores.overall || 50,
        note: scores.reasoning?.slice(0, 100),
      },
    ];

    return {
      itemId,
      overall: Math.round(scores.overall || 50),
      dimensions: {
        quality: Math.round(scores.quality || 50),
        impact: Math.round(scores.impact || 50),
        novelty: Math.round(scores.novelty || 50),
      },
      factors,
      method: "ai",
    };
  } catch (e: any) {
    // Fallback to heuristic on AI failure
    return heuristicScorePaper(itemId);
  }
}

/**
 * Calculate relevance score between a paper and a query/topic.
 *
 * Uses keyword matching + embedding similarity if available.
 *
 * @param itemId - Paper to score
 * @param query - Topic/question to score against
 * @param useEmbeddings - Whether to use semantic similarity (default: true if available)
 * @returns Relevance score 0-100
 */
export async function scoreRelevance(
  itemId: number,
  query: string,
  useEmbeddings: boolean = true
): Promise<{ score: number; method: "keyword" | "embedding" }> {
  const item = await Zotero.Items.getAsync(itemId);
  if (!item) {
    return { score: 0, method: "keyword" };
  }

  const title = item.getField("title") || "";
  const abstract = item.getField("abstractNote") || "";

  if (useEmbeddings) {
    try {
      const { EmbeddingsManager } = await import("../../../ai/EmbeddingsManager");
      const manager = new EmbeddingsManager();
      const queryEmb = await manager.embedText(query);
      const paperText = `${title} ${abstract}`;
      const paperEmb = await manager.embedText(paperText.slice(0, 2000));

      // Cosine similarity
      let dot = 0, normA = 0, normB = 0;
      for (let i = 0; i < queryEmb.length; i++) {
        dot += queryEmb[i] * paperEmb[i];
        normA += queryEmb[i] * queryEmb[i];
        normB += paperEmb[i] * paperEmb[i];
      }
      const similarity = dot / (Math.sqrt(normA) * Math.sqrt(normB) + 1e-8);

      return { score: Math.round(similarity * 100), method: "embedding" };
    } catch {
      // Fall through to keyword
    }
  }

  // Keyword-based fallback
  const queryWords = query.toLowerCase().split(/\s+/).filter(w => w.length > 2);
  const paperText = `${title} ${abstract}`.toLowerCase();

  const matches = queryWords.filter(w => paperText.includes(w)).length;
  const score = queryWords.length > 0 ? (matches / queryWords.length) * 100 : 0;

  return { score: Math.round(score), method: "keyword" };
}
