/**
 * Anchor-Probe 通用判决器 — 类型定义（领域无关）。
 *
 * 设计原则：核心判决器只操作抽象的「锚点」「事实向量」「id 集合」，
 * 不感知任何学科 / 领域 / 任务语义。所有差异下沉到 JudgeProfile。
 *
 * 学术审计、商业分析、通用问答，都只是同一判决器的不同 profile。
 */

import type { ZodType } from "zod";

/**
 * 锚点：锚定阶段从外部源拉取的事实片段（只读舱的基本单元）。
 * 领域无关 —— 既可以是 PubMed 摘要，也可以是财报段落或网页正文。
 */
export interface Anchor {
  /** 稳定唯一 id（判决 B 孤儿核查的 id 全集来源） */
  id: string;
  /** 原文内容（embedding 输入 + 冲突点呈现） */
  content: string;
  /** 来源标记（provider id 或工具名） */
  source: string;
  timestamp?: number;
  /** 与其他锚点矛盾的原文片段（锚定时提取，判决 A 转向时回灌给 AI） */
  conflictPoints?: string[];
  /** 预计算向量（缺省由判决器在 primeSession 时补算） */
  embedding?: number[];
}

export interface AnchorBundle {
  anchors: Anchor[];
  /** 锚定时记录的降级（源不足 / 某源失败 / embedding 缺失等），透明化 */
  degradations: string[];
}

/**
 * 探针 claim：AI 每轮通过 record-claim 工具登记的事实断言。
 * 判决器据此做偏离 / 孤儿 / 增益判定。
 */
export interface ProbeClaim {
  /** claim 文本（判决 A 偏离、判决 C 增益的 embedding 输入） */
  text: string;
  /** 该 claim 声称支撑它的来源 id（判决 B 孤儿核查输入） */
  sourceIds: string[];
  reasoning?: string;
  /** 登记轮次 */
  round: number;
  embedding?: number[];
}

/** 判决阈值（全部可由 profile 覆盖，运行时亦可调）。 */
export interface ProbeThresholds {
  /** 判决 A：本轮 claim 与锚点池质心相似度低于此 → 强制转向 */
  deviation: number;
  /** 判决 A：相似度高于此且持续 stableRounds 轮 → 鼓励深挖 */
  stableSim: number;
  stableRounds: number;
  /** 判决 C：新增 claim 向量与池平均距离低于此、持续 gainRounds 轮 → 终止 */
  gainFloor: number;
  gainRounds: number;
  /** 物理熔断（最大轮次，非 AI 自评） */
  maxLoops: number;
}

export const DEFAULT_THRESHOLDS: ProbeThresholds = {
  deviation: 0.3,
  stableSim: 0.7,
  stableRounds: 3,
  gainFloor: 0.05,
  gainRounds: 2,
  maxLoops: 15,
};

/** 锚点源适配器：把任意检索 / 数据源抽象成统一的锚点产出。 */
export interface AnchorProvider {
  id: string;
  /** 拉取锚点（query 由锚定阶段提供） */
  fetch(query: string, opts?: AnchorFetchOpts): Promise<Anchor[]>;
}

export interface AnchorFetchOpts {
  maxPerSource?: number;
  /** 协作取消标志（锚定超时时置 aborted） */
  signal?: { aborted: boolean };
}

/**
 * 判决器 profile：承载所有学科 / 领域 / 任务差异。
 * 核心判决器只读其字段，不感知语义。
 */
export interface JudgeProfile {
  id: string;
  /** 锚点源（可多个，锚定时并行拉取） */
  anchorProviders: AnchorProvider[];
  /** 最少有效锚点数；不足 → degradations 记录（onAnchorInsufficient='fail' 时才硬失败） */
  minAnchors: number;
  thresholds: ProbeThresholds;
  /** 凭证 id 类型枚举（必含降级值 'url' | 'other' | 'none'，避免非论文证据硬失败） */
  credentialTypes: string[];
  /** 证据分类法（领域无关注入：{ taxonomyName: [levels] }，或缺省） */
  evidenceTaxonomy?: Record<string, string[]>;
  /** claim 登记工具名（AI 每轮调它产出 ProbeClaim；不强制，缺省则判决 A/C 降级） */
  claimToolName?: string;
  /** 终审报告 schema（profile 提供 zod，buildResult 用 generateObject 校验） */
  reportSchema?: ZodType;
  /** 锚点不足时的策略：degrade=透明记录继续 / fail=硬失败 */
  onAnchorInsufficient: "degrade" | "fail";
}

/** 每轮判决信号（决定 steer / cancel 动作）。 */
export type ProbeVerdict =
  | { kind: "none" }
  | { kind: "deviate"; conflicts: string[] }
  | { kind: "encourage" }
  | { kind: "orphan"; orphanClaims: ProbeClaim[] }
  | { kind: "saturated" }
  | { kind: "circuit_break" };

/** per-session 判决器状态（registry 管理）。 */
export interface ProbeSessionState {
  profileId: string;
  anchors: Anchor[];
  /** 锚点池质心向量（判决 A 基线） */
  anchorCentroid: number[] | null;
  claims: ProbeClaim[];
  /** 已登记的 claim 向量池（判决 C 增益基准） */
  claimVectors: number[][];
  /** 已知合法 id 全集（锚点 id + 历轮已登记 sourceIds） */
  knownIds: Set<string>;
  /** 连续高相似度轮数（判决 A 鼓励深挖计数） */
  stableCount: number;
  /** 连续低增益轮数（判决 C 饱和计数） */
  lowGainCount: number;
  degradations: string[];
  startedAt: number;
}
