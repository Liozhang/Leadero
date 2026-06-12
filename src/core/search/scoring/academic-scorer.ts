/**
 * Academic Article Scorer — 5-dimension academic-specific scoring
 *
 * Ported from spider_article/src/academic/scoring.py.
 * Complements the general heuristicScoreSearchResult() with academic-specific dimensions.
 *
 * Dimensions (total 0-100):
 *   1. Citation Impact      (0-30)
 *   2. Journal Tier         (0-30)
 *   3. Recency              (0-15)
 *   4. Peer Review Status   (0-15)
 *   5. Domain Relevance     (0-10)
 */

import type { ScoreFactor } from "../../skill/builtin/atomic/paper-quality-scorer";

// ---------------------------------------------------------------------------
// Journal tier mapping — 60+ entries including CS/AI top venues
// ---------------------------------------------------------------------------

const JOURNAL_TIERS: ReadonlyMap<string, number> = new Map([
  // ── Top tier (30): Nature / Science / Cell series ──
  ["nature", 30],
  ["science", 30],
  ["cell", 30],
  ["new england journal of medicine", 30],
  ["nejm", 30],
  ["lancet", 30],

  // ── High-impact sub-journals (24-25) ──
  ["nature biotechnology", 25],
  ["nature methods", 25],
  ["nature genetics", 25],
  ["nature medicine", 25],
  ["nature neuroscience", 25],
  ["nature immunology", 25],
  ["nature cell biology", 25],
  ["nature chemical biology", 25],
  ["nature structural & molecular biology", 25],
  ["nature materials", 25],
  ["nature physics", 25],
  ["nature chemistry", 25],
  ["cancer cell", 25],
  ["immunity", 25],
  ["neuron", 25],
  ["molecular cell", 25],
  ["nature communications", 24],
  ["cell systems", 24],
  ["cell reports", 24],
  ["cell reports medicine", 24],

  // ── AI/CS top conferences (25) ──
  ["neurips", 25],
  ["nips", 25],                     // historical name
  ["icml", 25],
  ["iclr", 25],
  ["acl", 25],
  ["emnlp", 24],
  ["naacl", 23],
  ["cvpr", 25],
  ["iccv", 25],
  ["eccv", 24],
  ["aaai", 25],
  ["ijcai", 24],
  ["icse", 22],
  ["sigkdd", 24],
  ["kdd", 24],
  ["www", 22],
  ["sigir", 22],
  ["osdi", 25],
  ["sosp", 25],
  ["chi", 23],

  // ── AI/CS top journals (22-25) ──
  ["journal of machine learning research", 25],
  ["jmlr", 25],
  ["ieee transactions on pattern analysis and machine intelligence", 25],
  ["tpami", 25],
  ["nature machine intelligence", 24],
  ["artificial intelligence", 23],
  ["ieee transactions on neural networks and learning systems", 22],

  // ── Strong (18-22) ──
  ["pnas", 22],
  ["genome biology", 21],
  ["genome research", 21],
  ["the embo journal", 20],
  ["embo journal", 20],
  ["bioinformatics", 20],
  ["briefings in bioinformatics", 20],
  ["plos biology", 20],
  ["plos computational biology", 20],
  ["elife", 20],
  ["nucleic acids research", 20],
  ["bmc genomics", 18],
  ["bmc bioinformatics", 18],
  ["gigascience", 18],
  ["database", 17],

  // ── Chinese core journals (15-20) ──
  ["中国科学", 20],
  ["科学通报", 18],
  ["遗传", 15],
  ["生物化学与生物物理进展", 15],

  // ── Preprints (6-12) ──
  ["biorxiv", 12],
  ["medrxiv", 10],
  ["arxiv preprint", 8],
  ["arxiv", 8],
  ["research square", 6],
]);

// ---------------------------------------------------------------------------
// Domain relevance keywords
// ---------------------------------------------------------------------------

const DOMAIN_KEYWORDS: readonly string[] = [
  // Bioinformatics
  "bioinformatics", "genomics", "transcriptomics", "single cell",
  "rna-seq", "chip-seq", "sequence alignment", "variant calling",
  "spatial transcriptomics", "multi-omics", "metagenomics",
  "生物信息", "基因组", "转录组", "单细胞", "测序", "多组学",
  // Biological foundation models
  "foundation model", "protein language model", "genomic model",
  "ESM", "AlphaFold", "RoseTTAFold", "scGPT", "scFoundation",
  "GeneCompass", "DNABERT", "HyenaDNA", "Evo", "Enformer",
  "protein design", "protein generation", "diffusion model",
  "biological sequence", "single cell foundation",
  "基础模型", "蛋白质语言模型", "基因组大模型", "蛋白设计",
  "生物序列", "单细胞基础模型",
  // AI medical
  "AI medical", "medical imaging", "computational pathology",
  "whole slide image", "radiology AI", "clinical NLP",
  "drug discovery", "molecular generation", "virtual screening",
  "precision medicine", "digital health", "diagnosis",
  "AI医疗", "医学影像", "病理AI", "药物发现", "分子生成",
  "精准医疗", "辅助诊断", "数字健康", "临床试验",
  // Agent systems
  "AI agent", "LLM agent", "autonomous agent", "multi-agent",
  "tool calling", "function calling", "agentic",
  "scientific discovery", "lab automation", "self-driving lab",
  "retrieval augmented", "RAG", "reasoning",
  "智能体", "多智能体", "自主Agent", "工具调用",
  "科学发现", "自动化实验室", "推理",
  // AI/ML techniques
  "machine learning", "deep learning", "neural network",
  "transformer", "large language model", "generative AI",
  "graph neural network", "contrastive learning",
  "机器学习", "深度学习", "人工智能", "大模型", "图神经网络",
];

// ---------------------------------------------------------------------------
// Input / Output types
// ---------------------------------------------------------------------------

/** Input metadata for academic scoring */
export interface AcademicArticleMeta {
  title: string;
  abstract: string;
  citationCount: number;
  year: number | string;
  source: string;
  /** Journal / conference / container title */
  containerTitle?: string;
  /** e.g. "journalArticle" | "preprint" | "conferencePaper" | "review" */
  publicationType?: string;
  /** DOI — presence implies formal publication */
  doi?: string;
}

/** Output of academic scoring */
export interface AcademicScorerResult {
  /** Total score 0-100 */
  score: number;
  /** Per-dimension breakdown */
  factors: ScoreFactor[];
}

// ---------------------------------------------------------------------------
// Scoring helpers
// ---------------------------------------------------------------------------

function citationScore(citations: number): number {
  if (citations > 100) return 30;
  if (citations > 50)  return 25;
  if (citations > 20)  return 20;
  if (citations > 5)   return 12;
  if (citations > 0)   return 6;
  return 0;
}

function journalTierScore(containerTitle: string | undefined, source: string): number {
  const combined = `${containerTitle ?? ""} ${source}`.toLowerCase();

  for (const [key, score] of JOURNAL_TIERS) {
    if (combined.includes(key)) return score;
  }

  // Domain-based inference
  const domainLower = source.toLowerCase();
  if (domainLower.includes(".edu") || domainLower.includes("ac.")) return 12;
  if (domainLower.includes("doi.org")) return 8;

  return 5; // unknown journal baseline
}

function recencyScore(year: number | string): number {
  if (year === undefined || year === null || year === "") return 3;

  const pubYear = typeof year === "string"
    ? parseInt(year.match(/\d{4}/)?.[0] ?? "0", 10)
    : year;

  if (isNaN(pubYear) || pubYear === 0) return 3;

  const currentYear = new Date().getFullYear();
  if (pubYear === currentYear)     return 15;
  if (pubYear === currentYear - 1) return 12;
  if (pubYear >= currentYear - 2)  return 8;
  return 3;
}

function peerReviewScore(publicationType: string | undefined, doi: string | undefined): number {
  const hasDoi = !!doi;
  const pt = (publicationType ?? "").toLowerCase();

  if (pt === "journalarticle" || pt === "journal_article" || pt === "journal article") return 15;
  if (pt === "review")                    return 15;
  if (pt === "clinicaltrial" || pt === "clinical_trial") return 15;
  if (pt === "preprint")                  return hasDoi ? 10 : 5;
  if (pt === "conferencepaper" || pt === "conference_paper") return 8;

  // Unknown type: DOI implies formal publication
  return hasDoi ? 10 : 3;
}

function relevanceScore(title: string, abstract: string): number {
  const titleLower = (title ?? "").toLowerCase();
  const abstractSlice = (abstract ?? "").slice(0, 3000).toLowerCase();

  const matched = new Set<string>();
  let titleMatches = 0;

  for (const kw of DOMAIN_KEYWORDS) {
    const kwLower = kw.toLowerCase();
    if (titleLower.includes(kwLower)) {
      matched.add(kw);
      titleMatches++;
    } else if (abstractSlice.includes(kwLower)) {
      matched.add(kw);
    }
  }

  // Same formula as Python: matched*3 + titleExtra*2, capped at 25, scaled to 0-10
  const raw = matched.size * 3 + Math.max(0, titleMatches - matched.size + titleMatches) * 2;
  return Math.min(10, Math.round(raw * 0.4));
}

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------

/**
 * Score an academic article across 5 dimensions.
 *
 * Total: 0-100 (citation 30 + journal 30 + recency 15 + peerReview 15 + relevance 10).
 */
export function scoreAcademicArticle(meta: AcademicArticleMeta): AcademicScorerResult {
  const factors: ScoreFactor[] = [];

  // 1. Citation Impact (0-30)
  const s1 = citationScore(meta.citationCount);
  factors.push({
    name: "Citation Impact",
    score: s1,
    weight: 0.30,
    contribution: s1 * 0.30,
    note: `${meta.citationCount} citations`,
  });

  // 2. Journal Tier (0-30)
  const s2 = journalTierScore(meta.containerTitle, meta.source);
  factors.push({
    name: "Journal Tier",
    score: s2,
    weight: 0.30,
    contribution: s2 * 0.30,
    note: meta.containerTitle ?? meta.source,
  });

  // 3. Recency (0-15)
  const s3 = recencyScore(meta.year);
  factors.push({
    name: "Recency",
    score: s3,
    weight: 0.15,
    contribution: s3 * 0.15,
    note: `${meta.year}`,
  });

  // 4. Peer Review Status (0-15)
  const s4 = peerReviewScore(meta.publicationType, meta.doi);
  factors.push({
    name: "Peer Review",
    score: s4,
    weight: 0.15,
    contribution: s4 * 0.15,
    note: meta.publicationType ?? (meta.doi ? "has DOI" : "unknown"),
  });

  // 5. Domain Relevance (0-10)
  const s5 = relevanceScore(meta.title, meta.abstract);
  factors.push({
    name: "Domain Relevance",
    score: s5,
    weight: 0.10,
    contribution: s5 * 0.10,
    note: `keyword match`,
  });

  const total = Math.round(factors.reduce((sum, f) => sum + f.contribution, 0));

  return { score: total, factors };
}
