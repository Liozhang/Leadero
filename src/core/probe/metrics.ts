/**
 * Anchor-Probe 判决器 — 纯函数指标（领域无关）。
 *
 * 全部基于向量数学与集合运算，不含任何学科 / 领域语义。
 * 这是「硬判决」的数学底座：可计算、可复现、不依赖 AI 自评。
 */

import { cosineSimilarity } from "../../utils/cosineSimilarity";

/**
 * 计算向量集合的质心（逐元素平均）。
 * 维度不一致的向量被跳过；空集返回 null。
 */
export function computeCentroid(vectors: number[][]): number[] | null {
  const usable = vectors.filter((v) => Array.isArray(v) && v.length > 0);
  if (usable.length === 0) return null;
  const dim = usable[0].length;
  const sum = new Array<number>(dim).fill(0);
  for (const v of usable) {
    if (v.length !== dim) continue;
    for (let i = 0; i < dim; i++) sum[i] += v[i];
  }
  return sum.map((s) => s / usable.length);
}

/**
 * 判决 A 指标：单个向量与锚点质心的余弦相似度。
 * 越高 → 越贴近事实基线；越低 → 越偏离（触发强制转向）。
 */
export function similarityToCentroid(
  vec: number[],
  centroid: number[] | null,
): number {
  if (!centroid || centroid.length === 0 || vec.length === 0) return 0;
  return cosineSimilarity(vec, centroid);
}

/**
 * 判决 C 指标：单个新增向量相对已有向量池的「新颖度」。
 * 定义为 1 − 平均余弦相似度。越大 → 带来的新信息越多；越小 → 与已知冗余。
 */
export function meanNovelty(vec: number[], pool: number[][]): number {
  if (pool.length === 0) return 1;
  let sum = 0;
  for (const p of pool) {
    sum += cosineSimilarity(vec, p);
  }
  return 1 - sum / pool.length;
}

/**
 * 判决 B 指标：在一组 source id 中找出不属于已知合法集合的「孤儿」id。
 * 纯集合差运算 —— claim 引用了未被任何锚点 / 历轮登记背书的来源即孤儿。
 */
export function findOrphanSourceIds(
  sourceIds: string[],
  knownIds: Set<string>,
): string[] {
  return sourceIds.filter((id) => id && !knownIds.has(id));
}
