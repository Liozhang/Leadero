import { getPref } from "../../utils/prefs";

/**
 * Number of recent conversation rounds to preserve during context compression.
 * Configurable via pref `context.keepRecentRounds` (default 5).
 * Reads fresh each call so config changes take effect immediately.
 */
export function getKeepRecentRounds(): number {
  const raw = getPref("context.keepRecentRounds");
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 1) return 5;
  return Math.min(Math.floor(raw), 50); // clamp 1..50
}
/** Messages per round (user + assistant = 1 round) */
export const MESSAGES_PER_ROUND = 2;

// ── Multi-agent concurrency ──────────────────────────────

/** 默认子 agent 并发上限（pref 未设置时使用） */
export const DEFAULT_MAX_CONCURRENT_SUBAGENTS = 3;

/** 允许的最小/最大值（防止用户设置极端值） */
export const MIN_CONCURRENT_SUBAGENTS = 1;
export const MAX_CONCURRENT_SUBAGENTS_CAP = 10;

/**
 * 读取当前子 agent 并发上限。
 * 每次调用都重新读 pref（不缓存）—— 配置变更立即生效。
 *
 * 同时也是 RequestQueue 的并发上限，确保请求级和 agent 级并发一致。
 */
export function getSubAgentMaxConcurrent(): number {
  const raw = getPref("agent.subAgentMaxConcurrent");
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return DEFAULT_MAX_CONCURRENT_SUBAGENTS;
  }
  const clamped = Math.max(
    MIN_CONCURRENT_SUBAGENTS,
    Math.min(MAX_CONCURRENT_SUBAGENTS_CAP, Math.floor(raw)),
  );
  return clamped;
}

/**
 * Whether the Deep Research investigation phase should run its per-dimension
 * sub-tasks concurrently. Default true (each dimension is an independent deep
 * dive and parallelizing cuts wall-clock from N× to ~1× subject to the
 * concurrency cap). Set the pref `research.investigationParallel` to false to
 * force the legacy serial path at runtime — useful for bisecting regressions or
 * for providers that don't tolerate concurrent requests well.
 *
 * Reads fresh each call so config changes take effect on the next research run.
 */
export function getInvestigationParallel(): boolean {
  const raw = getPref("research.investigationParallel");
  // Default ON when the pref is unset; honor an explicit boolean otherwise.
  if (typeof raw === "boolean") return raw;
  return true;
}
