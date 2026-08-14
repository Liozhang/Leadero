/**
 * 学术审计 profile —— 学科通用的学术研究配置。
 *
 * 锚点源：学术检索（10 源）+ Zotero 本地库（用户已读文献作去偏基线）。
 * 凭证：覆盖学术 id + 降级值（url/other/none），CS 会议论文/中文文献也能溯源。
 * 证据分类法：分学科分流（medical/computational/formal/social/generic），
 *   不把临床金字塔强加给 CS / 数学 / 社科 —— 这是「学科通用」的关键。
 */

import { z } from "zod";
import { AcademicSearchProvider } from "../providers/academicSources";
import { LibrarySearchProvider } from "../providers/librarySources";
import { DEFAULT_THRESHOLDS } from "../types";
import type { JudgeProfile } from "../types";

/** 单条审计 claim 的结构化 schema（buildResult 用 generateObject 强制）。 */
export const AuditClaimZod = z.object({
  claim: z.string(),
  polarity: z.enum(["promotes", "inhibits", "neutral", "feedback", "none"]),
  evidenceTaxonomy: z.enum(["medical", "computational", "formal", "social", "generic"]),
  // 随 taxonomy 释义，不绑死临床等级 —— CS 走 benchmark/ablation，数学走 proof
  evidenceLevel: z.string(),
  credentialType: z.enum([
    "doi", "pmid", "arxiv", "ssrn", "semanticScholarId", "openalexId",
    "url", "other", "none",
  ]),
  credentialId: z.string(),
  confidence: z.number().min(0).max(1),
  isOrphan: z.boolean(),
  familiarity: z.number().min(0).max(1),
});

/** 终审报告 schema —— 每条论断强制带凭证 + 证据等级 + 置信度。 */
export const AuditReportZod = z.object({
  topic: z.string(),
  detectedDomain: z.string(),
  tensionAxes: z
    .array(z.object({ name: z.string(), poleA: z.string(), poleB: z.string() }))
    .optional(), // 纯理论学科可无二元张力轴
  entities: z.array(z.string()),
  claims: z.array(AuditClaimZod),
  conflicts: z.array(z.string()),
  unfamiliarOutliers: z.array(z.string()),
  saturationMetrics: z.object({
    iterations: z.number(),
    marginalGain: z.number(),
    claimCount: z.number(),
    entityCount: z.number(),
    conflictCount: z.number(),
  }),
  biasesDeclined: z.array(z.string()),
  coverageGaps: z.array(z.string()),
  // 所有降级透明化（MeSH 不可用 / embedding 缺失 / 空库 / 孤源），便于审计
  degradations: z.array(z.string()),
});

export const academicProfile: JudgeProfile = {
  id: "academic",
  anchorProviders: [new AcademicSearchProvider(), new LibrarySearchProvider()],
  minAnchors: 3,
  thresholds: DEFAULT_THRESHOLDS,
  credentialTypes: [
    "doi", "pmid", "arxiv", "ssrn", "semanticScholarId", "openalexId",
    "url", "other", "none",
  ],
  evidenceTaxonomy: {
    medical: ["meta-analysis", "systematic-review", "cohort", "case-control", "case-report", "mechanistic"],
    computational: ["benchmark", "ablation", "simulation", "theoretical"],
    formal: ["proof", "conjecture", "lemma"],
    social: ["qualitative", "observational", "survey", "experimental"],
    generic: ["expert-opinion", "review", "empirical", "theoretical"],
  },
  claimToolName: "record-claim",
  reportSchema: AuditReportZod,
  onAnchorInsufficient: "degrade",
};
