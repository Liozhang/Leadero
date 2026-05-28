/**
 * Paper Scorer Atomic Capability
 *
 * Score papers based on various quality and relevance signals.
 * Supports both heuristic scoring and AI-based scoring.
 *
 * Architecture: Atomic Capability → Used by skill handlers
 */

import { getPrefDynamic } from "../../../../utils/prefs";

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
const PAPER_META_CACHE_MAX = 500;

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
      // Evict oldest entries when cache exceeds limit
      if (paperMetaCache.size >= PAPER_META_CACHE_MAX) {
        const oldest = [...paperMetaCache.entries()]
          .sort((a, b) => a[1].timestamp - b[1].timestamp)
          .slice(0, paperMetaCache.size - PAPER_META_CACHE_MAX + 1);
        for (const [key] of oldest) paperMetaCache.delete(key);
      }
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
      const s2Data = JSON.parse(s2Resp.responseText ?? "");
      result.s2CitationCount = s2Data.citationCount || 0;
      result.s2OpenAccess = !!s2Data.openAccessPdf;
    }
  } catch {
    // S2 data optional
  }

  // OpenAlex: journal total citations as impact proxy
  try {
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
      const oaData = JSON.parse(oaResp.responseText ?? "");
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

// ═══════════════════════════════════════════════════════════════
// Search Pipeline Scoring — ported from spider_article
// ═══════════════════════════════════════════════════════════════

/** Domain authority scores (ported from spider_article AUTHORITY_SITES) */
// spider_article integration: Expanded from spider_article AUTHORITY_SITES
export const DOMAIN_AUTHORITY: Record<string, number> = {
  // Top academic journals
  "nature.com": 10, "science.org": 10, "cell.com": 10,
  "nejm.org": 10, "lancet.com": 10, "pnas.org": 8,
  "pubmed.ncbi.nlm.nih.gov": 8,
  "pmc.ncbi.nlm.nih.gov": 8,           // spider_article integration
  // Preprints
  "biorxiv.org": 6,
  "medrxiv.org": 6,                     // spider_article integration
  "arxiv.org": 5,
  // AI/ML deep content
  "distill.pub": 9,
  "lilianweng.github.io": 8,
  "jalammar.github.io": 8,             // spider_article integration
  "thegradient.pub": 8,                // spider_article integration
  "paperswithcode.com": 7,             // spider_article integration
  // Major AI labs
  "deepmind.google": 9, "deepmind.com": 9,
  "openai.com": 8,
  "research.google": 8,                // spider_article integration
  "ai.meta.com": 7,                    // spider_article integration
  "blog.google": 7,                    // spider_article integration
  "anthropic.com": 8,
  // Biology foundation models
  "evolutionaryscale.ai": 9,
  "profluent.ai": 7,                   // spider_article integration
  "isomorphiclabs.com": 8,
  // AI medical
  "thelancet.com/digital-health": 10,  // spider_article integration
  "npjdigitalmed.org": 9,             // spider_article integration
  "jamanetwork.com": 8,               // spider_article integration
  // Agent/tools
  "langchain.com": 7,                  // spider_article integration
  "llamaindex.ai": 7,                  // spider_article integration
  "simonwillison.net": 7,              // spider_article integration
  // Community/bioinformatics
  "biostars.org": 7,                   // spider_article integration
  "bioconductor.org": 8,               // spider_article integration
  // General
  "github.com": 4,
  "medium.com": 3,
};

// spider_article integration: Expanded from spider_article DOMAIN_KEYWORDS
/** Domain keywords covering 5 research areas (ported from spider_article DOMAIN_KEYWORDS) */
const DOMAIN_KEYWORDS: string[] = [
  // Bioinformatics
  "bioinformatics", "genomics", "transcriptomics", "single cell",
  "rna-seq", "chip-seq", "sequence alignment", "variant calling",
  "spatial transcriptomics", "multi-omics", "metagenomics",
  "proteomics", "metabolomics", "microbiome", "genome assembly",
  "phylogenetics", "gene expression", "differential expression",
  "scRNA-seq", "ATAC-seq", "ChIP-seq",
  // Bioinformatics (Chinese) — spider_article integration
  "生物信息", "基因组", "转录组", "单细胞", "测序", "多组学",
  // Biology foundation model
  "foundation model", "protein structure", "AlphaFold", "ESM",
  "RoseTTAFold", "scGPT", "scFoundation",              // spider_article integration
  "GeneCompass", "DNABERT", "HyenaDNA", "Evo",         // spider_article integration
  "Enformer", "geneformer", "protein language model",
  "genomic model",                                     // spider_article integration
  "protein design", "protein generation",              // spider_article integration
  "molecule generation", "drug target", "binding affinity",
  "biological sequence", "single cell foundation",     // spider_article integration
  // Biology foundation model (Chinese) — spider_article integration
  "基础模型", "蛋白质语言模型", "基因组大模型", "蛋白设计",
  "生物序列", "单细胞基础模型",
  // AI medical
  "medical imaging", "drug discovery", "precision medicine",
  "clinical trial", "diagnosis", "electronic health record",
  "radiology", "pathology", "medical AI", "healthcare AI",
  "pharmacogenomics", "biomarker",
  "computational pathology", "whole slide image",      // spider_article integration
  "clinical NLP", "virtual screening",                 // spider_article integration
  "molecular generation", "digital health",            // spider_article integration
  // AI medical (Chinese) — spider_article integration
  "AI医疗", "医学影像", "病理AI", "药物发现", "分子生成",
  "精准医疗", "辅助诊断", "数字健康", "临床试验",
  // Agent system
  "AI agent", "LLM agent", "multi-agent", "autonomous agent",
  "tool use", "RAG", "retrieval augmented", "chain of thought",
  "function calling", "agentic", "tool-augmented",
  "tool calling",                                     // spider_article integration
  "scientific discovery", "lab automation",            // spider_article integration
  "self-driving lab", "reasoning",                     // spider_article integration
  // Agent system (Chinese) — spider_article integration
  "智能体", "多智能体", "自主Agent", "工具调用",
  "科学发现", "自动化实验室", "推理",
  // AI/ML general
  "machine learning", "deep learning", "transformer", "neural network",
  "large language model", "generative AI", "diffusion model",
  "contrastive learning", "self-supervised", "representation learning",
  "fine-tuning", "pre-training", "prompt engineering",
  "graph neural network",                              // spider_article integration
  // AI/ML general (Chinese) — spider_article integration
  "机器学习", "深度学习", "人工智能", "大模型", "图神经网络",
];

/** Content feature detection patterns (ported from spider_article _content_features_score) */
const CODE_PATTERN = /```|import |def |class |library\(|pip install|conda install/;
const REFERENCE_PATTERN = /\[\d+\]|References|et al\.|doi:/;
const FIGURE_PATTERN = /Figure \d|Table \d|图\d|表\d/;
const STATISTICS_PATTERN = /p\s*[<>=]\s*0\.0?\d|n\s*=\s*\d+|CI\s*=/;

/** Search result metadata for heuristic scoring */
export interface SearchResultMeta {
  title: string;
  abstract: string;
  citationCount: number;
  year: number | string;
  source: string;
  url?: string;
  containerTitle?: string;
}

export interface HeuristicResult {
  score: number;
  factors: ScoreFactor[];
  fullTextAvailable: boolean;
}

/**
 * Fetch full text from a URL using static HTTP + DOMParser extraction.
 * Reuses the core logic from academic-search.ts visitWebpage handler.
 */
export async function fetchFullText(url: string): Promise<string | null> {
  if (!url || !url.startsWith("http")) return null;

  try {
    const resp = await Zotero.HTTP.request("GET", url, {
      headers: {
        "X-Plugin-Name": "leadero",
        "X-Leadero-Version": "0.1.0",
        "X-Addon-ID": "leadero@leadero.dev",
      },
      responseType: "text",
      timeout: 15000,
      errorDelayMax: 0,
    } as any);

    const html = resp.responseText || "";
    if (resp.status >= 400 || !html) return null;

    // Pre-truncate to avoid DOMParser choking on huge pages
    const truncatedHtml = html.length > 500_000 ? html.substring(0, 500_000) : html;

    const parser = new DOMParser();
    const doc = parser.parseFromString(truncatedHtml, "text/html");

    // Remove boilerplate
    const removeSelectors = ["script", "style", "nav", "footer", "header", "aside", "iframe", "noscript", ".ad", ".sidebar", ".comment"];
    for (const sel of removeSelectors) {
      doc.querySelectorAll(sel).forEach((el: Element) => el.remove());
    }

    // Extract main content: article → main → largest div
    const articleEl = doc.querySelector("article");
    const mainEl = doc.querySelector("main");

    const contentEl = articleEl || mainEl || (() => {
      let maxLen = 0;
      let best: Element | null = null;
      const divs = doc.querySelectorAll("div, section");
      const limit = Math.min(divs.length, 200);
      for (let i = 0; i < limit; i++) {
        const len = (divs[i].textContent || "").length;
        if (len > maxLen) { maxLen = len; best = divs[i]; }
      }
      return best;
    })();

    if (!contentEl) return null;

    let text = (contentEl.textContent || "").replace(/\s+/g, " ").trim();
    if (text.length < 100) return null;

    // spider_article integration: Post-clean content and check for garbage
    text = postCleanContent(text);
    if (isGarbageContent(text)) return null;

    // Cap at 50000 chars to prevent memory bloat from huge pages
    // (spider_article uses same limit via config max_content_length)
    // Consumers (scoring, AI eval) further truncate internally
    return text.length > 50_000 ? text.slice(0, 50_000) : text;
  } catch {
    return null;
  }
}

// spider_article integration: Ported from spider_article extractor.py
/**
 * Post-clean extracted text to remove residual noise.
 * Ported from spider_article's _post_clean_content.
 */
function postCleanContent(text: string): string {
  // Remove CSS rule leakage (.cls-*, {fill:xxx}, @media, etc.)
  text = text.replace(/\.\w+-\d+\{[^}]*\}/g, "");
  text = text.replace(/\{[a-z-]+:[^}]*\}/g, "");
  text = text.replace(/@media[^{]*\{[^}]*\}/g, "");
  text = text.replace(/\.cls-\d+\{[^}]*\}/g, "");

  // Remove template variable residue
  text = text.replace(/\{\{[^}]*\}\}/g, "");
  text = text.replace(/\{\{[^}]*$/gm, "");

  // Remove lines that are pure CSS/JS (only special characters)
  const lines = text.split(/\n/);
  const cleanedLines: string[] = [];
  for (const line of lines) {
    const stripped = line.trim();
    if (!stripped) {
      cleanedLines.push("");
      continue;
    }
    // Filter pure CSS/JS lines
    if (/^[\.\#\@\{\}\;\:\-\s\(\)\dpxem%]+$/.test(stripped)) {
      continue;
    }
    cleanedLines.push(line);
  }

  return cleanedLines.join("\n").replace(/\n{4,}/g, "\n\n\n").trim();
}

// spider_article integration: Ported from spider_article extractor.py
/**
 * Detect whether content is garbage (CSS/JS-heavy, template variables).
 * Ported from spider_article's _is_garbage_content.
 */
function isGarbageContent(text: string): boolean {
  if (text.length < 100) return true;

  // CSS/JS code ratio too high (>30% non-natural-language characters)
  const codeChars = (text.match(/[{}();:@#.%<>\[\]]/g) || []).length;
  const totalChars = text.length;
  if (totalChars > 0 && codeChars / totalChars > 0.3) return true;

  // Pure template variable content
  const templateCount = (text.match(/\{\{/g) || []).length;
  const wordCount = text.split(/\s+/).length;
  if (templateCount > 5 && templateCount > wordCount / 10) return true;

  return false;
}

/**
 * Heuristic scoring for search results — ported from spider_article quality.py
 *
 * 5-dimension, 100-point scale:
 * - Content Length (0-30): optimal 2000-5000 words
 * - Title Quality (0-20): 10-200 chars optimal
 * - Domain Keyword Matching (0-25): title 2x weight + content 1x
 * - Source Authority (0-15): domain-based scoring
 * - Content Features (0-10): code, references, figures, statistics
 *
 * When fullText is unavailable, uses abstract-only fallback for dimensions 1 and 5.
 */
export function heuristicScoreSearchResult(
  paper: SearchResultMeta,
  fullText?: string | null,
): HeuristicResult {
  const factors: ScoreFactor[] = [];
  const hasFullText = !!fullText && fullText.length > 100;
  const content = hasFullText ? fullText! : paper.abstract;
  const wordCount = content ? content.split(/\s+/).length : 0;

  // Dimension 1: Content length (0-30)
  let lengthScore: number;
  if (hasFullText) {
    // Full text scoring (ported from spider_article)
    if (wordCount < 500) lengthScore = 0;
    else if (wordCount > 50000) lengthScore = 10;
    else if (wordCount <= 2000) lengthScore = Math.round((wordCount / 2000) * 30);
    else if (wordCount <= 5000) lengthScore = 30;
    else lengthScore = Math.round(30 - ((wordCount - 5000) / 45000) * 20);
  } else {
    // Abstract-only: map length to score
    const abstractLen = paper.abstract.length;
    if (abstractLen < 50) lengthScore = 5;
    else if (abstractLen <= 300) lengthScore = Math.round((abstractLen / 300) * 20);
    else if (abstractLen <= 1000) lengthScore = 30;
    else lengthScore = 25;
  }
  factors.push({
    name: hasFullText ? "Content Length" : "Abstract Detail",
    score: lengthScore,
    weight: 0.30,
    contribution: lengthScore * 0.30,
    note: hasFullText ? `${wordCount} words` : `${paper.abstract.length} chars`,
  });

  // Dimension 2: Title quality (0-20)
  const titleLen = (paper.title || "").length;
  let titleScore: number;
  if (!paper.title) titleScore = 0;
  else if (titleLen >= 10 && titleLen <= 200) titleScore = 20;
  else if (titleLen >= 5 && titleLen <= 300) titleScore = 10;
  else titleScore = 5;
  factors.push({
    name: "Title Quality",
    score: titleScore,
    weight: 0.20,
    contribution: titleScore * 0.20,
    note: `${titleLen} chars`,
  });

  // Dimension 3: Domain keyword matching (0-25)
  const titleLower = (paper.title || "").toLowerCase();
  const contentLower = (content || "").slice(0, 3000).toLowerCase();
  let titleMatches = 0;
  let contentMatches = 0;
  for (const kw of DOMAIN_KEYWORDS) {
    if (titleLower.includes(kw.toLowerCase())) titleMatches++;
    if (contentLower.includes(kw.toLowerCase())) contentMatches++;
  }
  const keywordScore = Math.min(25, contentMatches * 3 + titleMatches * 2);
  factors.push({
    name: "Keyword Match",
    score: keywordScore,
    weight: 0.25,
    contribution: keywordScore * 0.25,
    note: `${titleMatches} title + ${contentMatches} content matches`,
  });

  // Dimension 4: Source authority (0-15)
  const domain = extractDomain(paper.url || "");
  let authorityScore = 3; // default for unknown
  for (const [site, score] of Object.entries(DOMAIN_AUTHORITY)) {
    if (domain.includes(site)) {
      authorityScore = score;
      break;
    }
  }
  factors.push({
    name: "Source Authority",
    score: authorityScore,
    weight: 0.15,
    contribution: authorityScore * 0.15,
    note: domain || "unknown",
  });

  // Dimension 5: Content features (0-10) or Citation count (0-10)
  let featureScore: number;
  if (hasFullText) {
    // Full text: detect code, references, figures, statistics
    let features = 0;
    if (CODE_PATTERN.test(content!)) features += 3;
    if (REFERENCE_PATTERN.test(content!)) features += 3;
    if (FIGURE_PATTERN.test(content!)) features += 2;
    if (STATISTICS_PATTERN.test(content!)) features += 2;
    featureScore = Math.min(10, features);
  } else {
    // Abstract-only: use citation count as proxy
    featureScore = paper.citationCount > 0
      ? Math.min(10, Math.log10(paper.citationCount + 1) * 3)
      : 0;
  }
  factors.push({
    name: hasFullText ? "Content Features" : "Citation Count",
    score: featureScore,
    weight: 0.10,
    contribution: featureScore * 0.10,
    note: hasFullText
      ? `${CODE_PATTERN.test(content!) ? "code " : ""}${REFERENCE_PATTERN.test(content!) ? "refs " : ""}${FIGURE_PATTERN.test(content!) ? "figs " : ""}${STATISTICS_PATTERN.test(content!) ? "stats" : ""}`
      : `${paper.citationCount} citations`,
  });

  const overall = Math.round(factors.reduce((sum, f) => sum + f.contribution, 0));

  return { score: overall, factors, fullTextAvailable: hasFullText };
}

/**
 * Fuse AI and heuristic scores — ported from spider_article _merge_scores
 *
 * - AI success: aiScore * aiWeight + heuristicScore * (1 - aiWeight)
 * - AI failure (aiScore === 0): heuristicScore * 0.6, capped at 50
 */
export function fuseScores(
  aiScore: number,
  heuristicScore: number,
  aiWeight: number = 0.7,
): number {
  if (aiScore === 0) {
    return Math.round(Math.min(heuristicScore * 0.6, 50));
  }
  return Math.round(aiScore * aiWeight + heuristicScore * (1 - aiWeight));
}

/** Extract domain from URL */
function extractDomain(url: string): string {
  try {
    const match = url.match(/^https?:\/\/([^/]+)/);
    if (!match) return "";
    let domain = match[1].toLowerCase();
    if (domain.startsWith("www.")) domain = domain.slice(4);
    return domain;
  } catch {
    return "";
  }
}
