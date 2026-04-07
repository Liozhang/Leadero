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
 * - Citation count (30%) - higher is better
 * - Recency (20%) - newer papers score higher
 * - Venue quality (20%) - journal vs conference vs arXiv
 * - References count (15%) - more references often indicates thorough review
 * - Altmetric score if available (15%)
 */
// Semantic Scholar citation cache (DOI → { count, timestamp })
const citationCache = new Map<string, { count: number; timestamp: number }>();
const CITATION_CACHE_TTL = 10 * 60 * 1000; // 10 minutes

export async function heuristicScorePaper(
  itemId: number
): Promise<PaperScore> {
  const item = await Zotero.Items.getAsync(itemId);
  if (!item) {
    throw new Error(`Item ${itemId} not found`);
  }

  const factors: ScoreFactor[] = [];

  // Factor 1: Citation count (from Semantic Scholar if available)
  let citationCount = 0;
  const doi = item.getField("DOI") || "";
  if (doi) {
    try {
      // Check cache first
      const cached = citationCache.get(doi);
      if (cached && Date.now() - cached.timestamp < CITATION_CACHE_TTL) {
        citationCount = cached.count;
      } else {
        const url = `https://api.semanticscholar.org/graph/v1/paper/DOI:${encodeURIComponent(doi)}?fields=citationCount`;
        const resp = await Zotero.HTTP.request("GET", url, {
          headers: { "Accept": "application/json" },
        } as any);
        if (resp.status < 400) {
          const data = JSON.parse(resp.responseText);
          citationCount = data.citationCount || 0;
          citationCache.set(doi, { count: citationCount, timestamp: Date.now() });
        }
      }
    } catch {
      // Ignore - citation data optional
    }
  }

  // Normalize citation score (log scale): 0 citations = 0, 1000+ = 100
  const citationScore = citationCount > 0 ? Math.min(100, Math.log10(citationCount + 1) * 25) : 0;
  factors.push({
    name: "Citation Count",
    score: citationScore,
    weight: 0.30,
    contribution: citationScore * 0.30,
    note: `${citationCount} citations`,
  });

  // Factor 2: Recency
  const dateStr = item.getField("date") || "";
  const year = parseInt(dateStr.match(/\d{4}/)?.[0] || "1900");
  const currentYear = new Date().getFullYear();
  const age = currentYear - year;
  // Newer = higher score: 0 years old = 100, 10+ years old = 0
  const recencyScore = age <= 0 ? 100 : Math.max(0, 100 - age * 10);
  factors.push({
    name: "Recency",
    score: recencyScore,
    weight: 0.20,
    contribution: recencyScore * 0.20,
    note: `Published ${age} years ago`,
  });

  // Factor 3: Venue quality (journal/conference vs preprint)
  const pubTitle = item.getField("publicationTitle") || "";
  const itemType = item.itemType;
  let venueScore = 50; // Default
  if (itemType === "journalArticle") {
    venueScore = 80; // Journal article
  } else if (itemType === "conferencePaper") {
    venueScore = 75; // Conference paper
  } else if (itemType === "preprint") {
    venueScore = 40; // Preprint (lower trust)
  } else if (itemType === "book") {
    venueScore = 85; // Book
  }
  factors.push({
    name: "Venue Type",
    score: venueScore,
    weight: 0.20,
    contribution: venueScore * 0.20,
    note: itemType,
  });

  // Factor 4: Reference count (thoroughness)
  // Zotero doesn't expose reference count directly; use abstract length as proxy for thoroughness
  const abstract = item.getField("abstractNote") || "";
  const abstractLength = abstract.length;
  // Longer abstract often correlates with more thorough paper (but not always)
  const abstractScore = Math.min(100, abstractLength / 3); // ~300 chars = 100
  factors.push({
    name: "Abstract Detail",
    score: abstractScore,
    weight: 0.15,
    contribution: abstractScore * 0.15,
    note: `${abstractLength} chars`,
  });

  // Factor 5: Altmetric / download count (if available via external API)
  // Skip for now - requires external service

  // Calculate weighted overall score
  const overall = factors.reduce((sum, f) => sum + f.contribution, 0);

  return {
    itemId,
    overall: Math.round(overall),
    dimensions: {
      impact: Math.round(citationScore),
      quality: Math.round(venueScore),
      novelty: Math.round(recencyScore),
    },
    factors,
    method: "heuristic",
  };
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
    const { default: AIProviderRegistry } = await import("../../../ai/AIProviderRegistry");
    const provider = AIProviderRegistry.getActive();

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
