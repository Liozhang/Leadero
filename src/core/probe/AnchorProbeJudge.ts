/**
 * AnchorProbeJudge — 通用判决器中间件（领域无关、按 session 挂载）。
 *
 * 心法「AI 主内，代码主外」：AI 只做推理与工具调用；本模块用确定性代码
 * 做三个硬判决（偏离转向 / 孤儿核查 / 增益停止），通过 engine.steer() /
 * cancelExecution() 发出硬信号，AI 无权自我评估「信息是否充分」。
 *
 * 挂载：servicesInit 启动时调 attach() 一次，全局订阅 agent:turn:end。
 * 启用：锚定阶段后调 primeSession(sessionId, profile, anchors)。
 * 路由：按 TURN_END 载荷的 sessionId 过滤 → agentEngineFactory.get(sid)
 *       反查 engine → steer/cancel（多 engine 队列隔离，无串台）。
 *
 * 时序：TURN_END 由 AgentExecutionLoop 同步 emit。本 handler 的同步段
 * （熔断 / 孤儿核查 / steer）在 emit 返回前完成 → 消息在下一轮顶部
 * drainSteeringQueue 注入。需要 embedding 的判决（偏离 / 增益）走异步段，
 * 最迟延后一轮注入 —— 对软引导可接受。
 */

import type { AIMessage } from "../../types/ai";
import { agentEvents, STREAM_EVENTS } from "../agent/AgentEventBus";
import agentEngineFactory from "../agent/AgentEngineFactory";
import {
  findOrphanSourceIds,
  meanNovelty,
  similarityToCentroid,
} from "./metrics";
import * as registry from "./registry";
import type {
  Anchor,
  JudgeProfile,
  ProbeClaim,
  ProbeSessionState,
  ProbeThresholds,
  ProbeVerdict,
} from "./types";

class AnchorProbeJudgeClass {
  private attached = false;

  /** 全局挂载（servicesInit 调一次）。幂等。 */
  attach(): void {
    if (this.attached) return;
    agentEvents.on(STREAM_EVENTS.TURN_END, this.onTurnEnd);
    this.attached = true;
  }

  /**
   * 反挂载（shutdownSequence 调用）：移除 attach() 注册的 TURN_END 订阅。
   * L-17: disable/enable 不重启进程，不 detach 会留下指向已拆毁 probe
   * registry 的僵尸回调。
   */
  detach(): void {
    if (!this.attached) return;
    agentEvents.off(STREAM_EVENTS.TURN_END, this.onTurnEnd);
    this.attached = false;
  }

  /**
   * 锚定后启用某 session 的判决：预算锚点向量 → 注册 session 状态。
   * embedding 失败时降级（判决 A 自动跳过），不硬失败。
   */
  async primeSession(
    sessionId: string,
    profileId: string,
    anchors: Anchor[],
    degradations: string[] = [],
  ): Promise<void> {
    const deps = [...degradations];
    try {
      const { default: embeddingsManager } = await import("../ai/EmbeddingsManager");
      const vecs = await embeddingsManager.embedBatch(anchors.map((a) => a.content));
      anchors.forEach((a, i) => {
        a.embedding = vecs[i];
      });
    } catch (e) {
      deps.push("anchor-embedding-unavailable");
      Zotero.debug(
        `[Leadero] AnchorProbe primeSession: anchor embedding failed, verdict A degraded: ${e}`,
      );
    }
    registry.primeSession(sessionId, profileId, anchors, deps);
  }

  /** 停止对某 session 的判决（终审 / 主动关闭）。 */
  disableSession(sessionId: string): void {
    registry.disableSession(sessionId);
  }

  /** 暴露给 buildResult：读取累积的 claim / 降级记录。 */
  getSession(sessionId: string): ProbeSessionState | undefined {
    return registry.getSession(sessionId);
  }

  // ── 事件处理 ──────────────────────────────────────────────

  private onTurnEnd = async (_event: string, data: any): Promise<void> => {
    try {
      const sessionId: string | undefined = data?.sessionId;
      if (!sessionId) return;
      const state = registry.getSession(sessionId);
      if (!state) return;
      const profile = registry.getProfile(state.profileId);
      if (!profile) return;
      const th = profile.thresholds;
      const round: number = data?.iteration ?? 0;

      // ── 同步段（emit 返回前完成）──────────────────────────

      // 物理熔断（非 AI 自评）
      if (round >= th.maxLoops) {
        this.cancel(sessionId);
        registry.disableSession(sessionId);
        Zotero.debug("[Leadero] AnchorProbe: circuit break → terminal");
        return;
      }

      // 提取本轮 claim（来自 record-claim 工具调用）
      const newClaims = this.extractClaims(data, profile.claimToolName, round);

      // 判决 B 孤儿核查（纯集合运算，同步 → 及时注入下轮）
      const orphanClaims: Array<{ claim: ProbeClaim; orphans: string[] }> = [];
      for (const c of newClaims) {
        const or = findOrphanSourceIds(c.sourceIds, state.knownIds);
        if (or.length > 0) orphanClaims.push({ claim: c, orphans: or });
      }
      if (orphanClaims.length > 0) {
        this.steer(sessionId, this.orphanMessage(orphanClaims));
      }
      // 登记本轮 sourceIds：下轮起这些 id 不再算孤儿（信任 AI 声明，下轮再核新 claim）
      for (const c of newClaims) {
        for (const id of c.sourceIds) state.knownIds.add(id);
      }

      if (newClaims.length === 0) return; // 无 claim → 判决 A/C 无输入

      // ── 异步段（embedding → 偏离 / 增益，可能延后一轮注入）──

      await this.embedClaims(newClaims, state);

      for (const c of newClaims) {
        state.claims.push(c);
        if (c.embedding) state.claimVectors.push(c.embedding);
      }

      const verdict = this.judgeAsync(state, newClaims, th);
      this.applyAsyncVerdict(sessionId, verdict);
    } catch (e) {
      // 事件 handler 抛错会被 AgentEventBus 吞，但显式记录便于诊断
      Zotero.debug(`[Leadero] AnchorProbe onTurnEnd error (swallowed): ${e}`);
    }
  };

  // ── claim 提取 ───────────────────────────────────────────

  /** 从本轮工具结果中提取 record-claim 调用 → ProbeClaim[]。 */
  private extractClaims(
    data: any,
    claimToolName: string | undefined,
    round: number,
  ): ProbeClaim[] {
    if (!claimToolName) return [];
    const results: any[] = Array.isArray(data?.toolResults) ? data.toolResults : [];
    const claims: ProbeClaim[] = [];
    for (const t of results) {
      if (!t || t.name !== claimToolName || t.success === false) continue;
      const args = this.parseClaimArgs(t.arguments);
      const facts: unknown[] = Array.isArray(args.facts) ? args.facts : [];
      const sourceIds: string[] = Array.isArray(args.sourceIds)
        ? args.sourceIds.map((x: unknown) => String(x))
        : [];
      for (const f of facts) {
        if (typeof f === "string" && f.trim()) {
          claims.push({
            text: f,
            sourceIds,
            reasoning: typeof args.reasoning === "string" ? args.reasoning : undefined,
            round,
          });
        }
      }
    }
    return claims;
  }

  private parseClaimArgs(a: any): { facts?: unknown[]; sourceIds?: unknown[]; reasoning?: string } {
    if (!a) return {};
    if (typeof a === "string") {
      try {
        return JSON.parse(a);
      } catch (e) {
        Zotero.debug("[Leadero] src\core\probe\AnchorProbeJudge: " + e);
        return {};
      }
    }
    return a as Record<string, unknown> as any;
  }

  private async embedClaims(claims: ProbeClaim[], state: ProbeSessionState): Promise<void> {
    if (claims.length === 0) return;
    try {
      const { default: embeddingsManager } = await import("../ai/EmbeddingsManager");
      const vecs = await embeddingsManager.embedBatch(claims.map((c) => c.text));
      claims.forEach((c, i) => {
        c.embedding = vecs[i];
      });
    } catch (e) {
      if (!state.degradations.includes("claim-embedding-unavailable")) {
        state.degradations.push("claim-embedding-unavailable");
      }
      Zotero.debug(`[Leadero] AnchorProbe: claim embedding failed, verdict A/C degraded: ${e}`);
    }
  }

  // ── 判决 A（偏离 / 鼓励）+ 判决 C（饱和）─────────────────

  private judgeAsync(
    state: ProbeSessionState,
    newClaims: ProbeClaim[],
    th: ProbeThresholds,
  ): ProbeVerdict {
    const embedded = newClaims.filter((c) => c.embedding && c.embedding.length > 0);

    // 判决 C 饱和（增益）：所有新 claim 向量相对池的新颖度均低于阈值
    if (embedded.length > 0 && state.claimVectors.length >= embedded.length) {
      const allLowGain = embedded.every(
        (c) => meanNovelty(c.embedding!, state.claimVectors) < th.gainFloor,
      );
      if (allLowGain) {
        state.lowGainCount++;
      } else {
        state.lowGainCount = 0;
      }
      if (state.lowGainCount >= th.gainRounds) {
        return { kind: "saturated" };
      }
    } else {
      state.lowGainCount = 0;
    }

    // 判决 A 偏离 / 鼓励：相对锚点质心
    if (state.anchorCentroid && embedded.length > 0) {
      const sims = embedded.map((c) => similarityToCentroid(c.embedding!, state.anchorCentroid));
      const minSim = Math.min(...sims);
      if (minSim < th.deviation) {
        state.stableCount = 0;
        const conflicts = state.anchors.flatMap((a) => a.conflictPoints ?? []).slice(0, 5);
        return { kind: "deviate", conflicts };
      }
      const allStable = sims.every((s) => s >= th.stableSim);
      state.stableCount = allStable ? state.stableCount + 1 : 0;
      if (state.stableCount >= th.stableRounds) {
        return { kind: "encourage" };
      }
    }
    return { kind: "none" };
  }

  private applyAsyncVerdict(sessionId: string, verdict: ProbeVerdict): void {
    switch (verdict.kind) {
      case "saturated":
        // 终审由 pipeline buildResult 接管（generateObject），此处只中断循环
        this.cancel(sessionId);
        registry.disableSession(sessionId);
        Zotero.debug("[Leadero] AnchorProbe: saturated → terminal");
        break;
      case "deviate":
        this.steer(sessionId, this.deviateMessage(verdict.conflicts));
        break;
      case "encourage":
        this.steer(sessionId, "事实基线覆盖稳定，可继续向纵深挖掘。");
        break;
      default:
        break;
    }
  }

  // ── 注入消息构造 ─────────────────────────────────────────

  private orphanMessage(orphans: Array<{ claim: ProbeClaim; orphans: string[] }>): string {
    const list = orphans
      .map(
        (o) =>
          `· "${o.claim.text.slice(0, 140)}"（缺凭证来源：${o.orphans.join(", ")}）`,
      )
      .join("\n");
    return (
      `以下结论缺乏可溯源的事实凭证（其来源 id 未出现在锚点或已登记来源中）：\n${list}\n` +
      `请为每条结论调用检索工具查证原始证据并登记有效的来源 id，否则该结论将在终审被丢弃。`
    );
  }

  private deviateMessage(conflicts: string[]): string {
    const tail = conflicts.length
      ? `\n已知冲突点（请解释或融合这些矛盾）：\n${conflicts.map((x) => `· ${x.slice(0, 200)}`).join("\n")}`
      : "";
    return `当前推导方向与初始事实基线偏离较大（相似度低于阈值）。请回到锚点依据重新推导，避免单一路径偏航。${tail}`;
  }

  // ── engine 反查与硬信号 ──────────────────────────────────

  private steer(sessionId: string, content: string): void {
    const engine = agentEngineFactory.get(sessionId);
    if (!engine) return;
    const msg: AIMessage = { role: "user", content };
    engine.steer(msg);
  }

  private cancel(sessionId: string): void {
    const engine = agentEngineFactory.get(sessionId);
    engine?.cancelExecution();
  }
}

/** 全局单例。servicesInit 调 attach()；pipeline 调 primeSession()。 */
export const anchorProbeJudge = new AnchorProbeJudgeClass();
export default anchorProbeJudge;
