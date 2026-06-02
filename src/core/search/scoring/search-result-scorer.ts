/**
 * Search Result Scorer — heuristic scoring for web search results
 *
 * Extracted from paper-scorer.ts for SRP.
 */

import type { ScoreFactor } from "../../skill/builtin/atomic/paper-quality-scorer";

/** Domain authority scores */
export const DOMAIN_AUTHORITY: Record<string, number> = {
  // Top academic journals
  "nature.com": 10, "science.org": 10, "cell.com": 10,
  "nejm.org": 10, "lancet.com": 10, "pnas.org": 8,
  "pubmed.ncbi.nlm.nih.gov": 8,
  "pmc.ncbi.nlm.nih.gov": 8,             // Preprints
  "biorxiv.org": 6,
  "medrxiv.org": 6,                       "arxiv.org": 5,
  // AI/ML deep content
  "distill.pub": 9,
  "lilianweng.github.io": 8,
  "jalammar.github.io": 8,               "thegradient.pub": 8,                  "paperswithcode.com": 7,               // Major AI labs
  "deepmind.google": 9, "deepmind.com": 9,
  "openai.com": 8,
  "research.google": 8,                  "ai.meta.com": 7,                      "blog.google": 7,                      "anthropic.com": 8,
  // Biology foundation models
  "evolutionaryscale.ai": 9,
  "profluent.ai": 7,                     "isomorphiclabs.com": 8,
  // AI medical
  "thelancet.com/digital-health": 10,    "npjdigitalmed.org": 9,               "jamanetwork.com": 8,                 // Agent/tools
  "langchain.com": 7,                    "llamaindex.ai": 7,                    "simonwillison.net": 7,                // Community/bioinformatics
  "biostars.org": 7,                     "bioconductor.org": 8,                 // General
  "github.com": 4,
  "medium.com": 3,
};

/** Domain keywords covering 5 research areas */
const DOMAIN_KEYWORDS: string[] = [
  // Bioinformatics
  "bioinformatics", "genomics", "transcriptomics", "single cell",
  "rna-seq", "chip-seq", "sequence alignment", "variant calling",
  "spatial transcriptomics", "multi-omics", "metagenomics",
  "proteomics", "metabolomics", "microbiome", "genome assembly",
  "phylogenetics", "gene expression", "differential expression",
  "scRNA-seq", "ATAC-seq", "ChIP-seq",
  // Bioinformatics
  // Biology foundation model
  "foundation model", "protein structure", "AlphaFold", "ESM",
  "RoseTTAFold", "scGPT", "scFoundation",                "GeneCompass", "DNABERT", "HyenaDNA", "Evo",           "Enformer", "geneformer", "protein language model",
  "genomic model",                                       "protein design", "protein generation",                "molecule generation", "drug target", "binding affinity",
  "biological sequence", "single cell foundation",       // Biology foundation model
  // AI medical
  "medical imaging", "drug discovery", "precision medicine",
  "clinical trial", "diagnosis", "electronic health record",
  "radiology", "pathology", "medical AI", "healthcare AI",
  "pharmacogenomics", "biomarker",
  "computational pathology", "whole slide image",        "clinical NLP", "virtual screening",                   "molecular generation", "digital health",              // AI medical
  // Agent system
  "AI agent", "LLM agent", "multi-agent", "autonomous agent",
  "tool use", "RAG", "retrieval augmented", "chain of thought",
  "function calling", "agentic", "tool-augmented",
  "tool calling",                                       "scientific discovery", "lab automation",              "self-driving lab", "reasoning",                       // Agent system
  // AI/ML general
  "machine learning", "deep learning", "transformer", "neural network",
  "large language model", "generative AI", "diffusion model",
  "contrastive learning", "self-supervised", "representation learning",
  "fine-tuning", "pre-training", "prompt engineering",
  "graph neural network",                                // AI/ML general
];

/** Content feature detection patterns */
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
 * Heuristic scoring for search results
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
