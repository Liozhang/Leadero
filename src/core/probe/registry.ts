/**
 * Anchor-Probe 判决器 — 注册表与 per-session 状态管理。
 *
 * 职责：管理 profile 注册、enabled-session 集合、判决器运行态。
 * 刻意不持有 AI / 引擎引用 —— 状态是纯数据，副作用（steer/cancel）由
 * AnchorProbeJudge 通过 agentEngineFactory.get(sid) 反查 engine 后执行。
 */

import { computeCentroid } from "./metrics";
import type {
  Anchor,
  JudgeProfile,
  ProbeSessionState,
} from "./types";

const profiles = new Map<string, JudgeProfile>();
const sessions = new Map<string, ProbeSessionState>();

/** 注册一个 profile（学术 / 通用 / 商业…）。重复 id 覆盖。 */
export function registerProfile(profile: JudgeProfile): void {
  profiles.set(profile.id, profile);
}

export function getProfile(id: string): JudgeProfile | undefined {
  return profiles.get(id);
}

export function listProfiles(): JudgeProfile[] {
  return Array.from(profiles.values());
}

/**
 * 锚定阶段调用：为某 session 注入锚点 + 启用判决。
 * anchors 应已带 embedding（由 AnchorProbeJudge.primeSession 预算）；
 * 若未带，质心为 null，判决 A 自动降级。
 */
export function primeSession(
  sessionId: string,
  profileId: string,
  anchors: Anchor[],
  degradations: string[] = [],
): void {
  const embedded = anchors.filter((a) => a.embedding && a.embedding.length > 0);
  const knownIds = new Set<string>(anchors.map((a) => a.id));
  sessions.set(sessionId, {
    profileId,
    anchors,
    anchorCentroid: embedded.length > 0 ? computeCentroid(embedded.map((a) => a.embedding!)) : null,
    claims: [],
    claimVectors: [],
    knownIds,
    stableCount: 0,
    lowGainCount: 0,
    degradations: [...degradations],
    startedAt: Date.now(),
  });
}

export function getSession(sessionId: string): ProbeSessionState | undefined {
  return sessions.get(sessionId);
}

/** 停止对某 session 的判决（终审 / 熔断 / 主动关闭时调用）。 */
export function disableSession(sessionId: string): void {
  sessions.delete(sessionId);
}

export function isEnabled(sessionId: string): boolean {
  return sessions.has(sessionId);
}
