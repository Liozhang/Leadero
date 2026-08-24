/**
 * DiscussionOrchestrator — 讨论室编排核心（单例，Map<sessionId, RoomRuntime>）。
 *
 * 架构裁决（压测 2026-08-21）：
 * - 新 discussion.* handler 层驱动，不复用 handleSendMessage（避开 busy 门
 *   "thinking 态不拦"的洞；自带 isRunning 守卫）
 * - 串行驱动 agentEngineFactory.create(sid).execute()——每轮传不同 soulId；
 *   参与者严格串行（并行会踩坏 provider registry / 权限栈 / setActiveSession
 *   三处全局态）
 * - write-ahead：每轮 execute 前把 turnState 落库（崩溃恢复阻断项）
 * - 事件只发 AgentEventBus（agentEvents），由 Hub bridge 订阅转发——编排器
 *   不持有任何窗口引用（流式身份阻断项：speaker_start/end 携带 soulId，
 *   不依赖被 30ms 节流剥字段的 content_delta）
 * - 错误面 = result.error / result.cancelled：单点失败跳过不废轮；引擎
 *   error-injection 的伪造发言（"I encountered an error..."）不落库为
 *   参与者发言（压测场景 7）
 * - 插话：运行中走 session 级 engine.steer()；暂停期只落库（下一轮历史
 *   自然带上）（压测场景 2——不走 per-window steeringQueue）
 *
 * 批次 1 范围：算法选人（加权轮转）+ 暂停点 + 三阶段状态机 + 崩溃恢复。
 * 批次 2：Facilitator LLM 介入 + 纪要式压缩 + Summary 生成。
 */

import type {
  DiscussionSession,
  DiscussionMessage,
  DiscussionPhase,
  DiscussionStatus,
  DiscussionTurnState,
  DiscussionSpeakerStartPayload,
} from "../../types/discussion";
import { DISCUSSION_EVENTS } from "../../types/discussion";
import { agentEvents } from "../agent/AgentEventBus";
import agentEngineFactory from "../agent/AgentEngineFactory";
import agentExecutionGate from "../agent/agentExecutionGate";
import discussionStore from "./DiscussionStore";
import SoulManager from "../soul/SoulManager";
import { getString } from "../../utils/locale";
import { info as logInfo, error as logError } from "../../utils/logger";
import {
  selectNextSpeakerPure,
  buildTranscriptHistory,
  parseFacilitatorDecision,
  parseRouterDecision,
  parseConvokeResult,
  resolveRouterSpeaker,
  stagnationThreshold,
} from "./discussionPure";
import { getSession as getChatSession } from "../memory/chat/SessionRepo";
import { getMessages as getChatMessages } from "../memory/chat/MessageRepo";
import { isRecoverableError, getRetryDelay } from "../agent/agentErrors";
import type { GuestSoulDraft } from "./discussionPure";
import progressWindowManager from "../progress/ProgressWindowManager";
import type { AIMessage } from "../../types/ai";

/** 讨论 turn 的 idle 超时：对齐 research 模式 10 分钟（重度限流退避不被误杀） */
const DISCUSSION_IDLE_TIMEOUT_MS = 600000;

/** 历史读取上限（压测场景 6：显式大 limit，chat 侧默认 50 是正确性 bug） */
const HISTORY_LIMIT = 500;

const USER_SOUL_ID = "user";

/** 主持人一次性 LLM 调用超时（介入/纪要/总结共用） */
const FACILITATOR_TIMEOUT_MS = 120000;

/** 自动流动防失控上限：连续自动轮达此数暂停等你（用户插话/手动继续清零） */
const MAX_AUTO_TURNS = 12;

/** 主持人旁白频率抑制：距上次旁白不足此轮数时，路由器附带的引导语丢弃 */
const FACILITATOR_ASIDE_MIN_GAP_ROUNDS = 3;

/** 纪要式压缩间隔：距上次压缩 ≥ max(6, participants×2) 轮时在轮次边界生成快照 */
function digestInterval(participantCount: number): number {
  return Math.max(6, participantCount * 2);
}

interface RoomRuntime {
  /** 是否有 turn 正在执行（isRunning 守卫，堵 busy 门 thinking 态的洞） */
  running: boolean;
  /** 路由 LLM 进行中（防止路由等待期的插话/自动流动再触发一个并发路由，
   *  造成双 turn 排队——2026-08-23 审计 P1-4） */
  routing: boolean;
  /** 主持人介入 LLM 调用进行中（防止与 proceed/routeNextTurn 穿插；
   *  2026-08-24 复审 P0-1：requestIntervention 整段必须原子化） */
  intervening: boolean;
  /** cancelTurn 请求标志（区别于 stop：只取消当前发言，讨论继续） */
  cancelTurnRequested: boolean;
  /** stop 请求标志：当前 turn 结束后整个讨论进入 ended */
  stopRequested: boolean;
  /** 当前 turn 的 engine 引用（cancelTurn / resolveApproval 路由） */
  currentEngine: ReturnType<typeof agentEngineFactory.create> | null;
  /** turnIndexSeq 的内存镜像：同步分配（await 间隙的插话不抢号），随 write-ahead 落库 */
  turnIndexSeq: number;
}

/** 阶段引导指令 key（走 customInstructions → dynamic 块，不进缓存前缀） */
const PHASE_INSTRUCTION_KEY: Record<
  DiscussionPhase,
  import("../../../typings/i10n").FluentMessageId
> = {
  discussion: "discussion-phase-instruction-open",
  ideation: "discussion-phase-instruction-clash",
  summary: "discussion-phase-instruction-close",
};

/** 阶段转场播报 key（facilitator 模板消息） */
const PHASE_LABEL_KEY: Record<
  DiscussionPhase,
  import("../../../typings/i10n").FluentMessageId
> = {
  discussion: "discussion-phase-label-discussion",
  ideation: "discussion-phase-label-ideation",
  summary: "discussion-phase-label-summary",
};

class DiscussionOrchestrator {
  private rooms = new Map<string, RoomRuntime>();

  /** 全局执行互斥：挂 agentExecutionGate（chat/discussion/research 共用同
   *  一条串行链，2026-08-23 审计 P1-8 用户裁决「加锁」）。所有 engine
   *  执行（发言轮 + 主持人一次性调用）跨会话、跨特性排队。 */
  private serialize<T>(task: () => Promise<T>): Promise<T> {
    return agentExecutionGate.run(task);
  }

  // ── Runtime access ──────────────────────────────────────

  private getRoom(sessionId: string, seedSeq?: number): RoomRuntime {
    let room = this.rooms.get(sessionId);
    if (!room) {
      room = {
        running: false,
        routing: false,
        intervening: false,
        cancelTurnRequested: false,
        stopRequested: false,
        currentEngine: null,
        turnIndexSeq: seedSeq ?? 0,
      };
      this.rooms.set(sessionId, room);
    }
    return room;
  }

  isRunning(sessionId: string): boolean {
    return this.rooms.get(sessionId)?.running ?? false;
  }

  // ── Session lifecycle ───────────────────────────────────

  async create(opts: {
    participants: string[];
    topicItemId?: number;
    topicText?: string;
    title?: string;
  }): Promise<DiscussionSession> {
    await discussionStore.initialize();
    // >=2 校验仅对"自定义召集"路径保留；quickStart 允许空名单开局（自动召集）
    if (opts.participants.length === 1) {
      throw new Error("A custom discussion needs 0 or >=2 participants");
    }
    const id = `disc_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const title =
      opts.title ??
      (opts.topicText
        ? opts.topicText.slice(0, 60)
        : getString("discussion-default-title"));
    const session = await discussionStore.createSession({
      id,
      title,
      topicItemId: opts.topicItemId,
      topicText: opts.topicText,
      participants: opts.participants,
      facilitatorSoulId: "discussion-facilitator",
    });
    // 主持人开场白（模板，批次 2 换 LLM facilitator）
    await this.saveSystemMessage(
      session,
      getString("discussion-facilitator-open", {
        args: { count: String(opts.participants.length) },
      }),
    );
    return (await discussionStore.getSession(id))!;
  }

  /** 启动恢复：running/paused → interrupted，等用户裁决（继续/放弃） */
  async recoverInterrupted(): Promise<void> {
    await discussionStore.initialize();
    const affected = await discussionStore.markInterruptedSessions();
    for (const s of affected) {
      logInfo(`[Discussion] session ${s.id} marked interrupted after restart`);
      agentEvents.emit(DISCUSSION_EVENTS.STATUS_CHANGE, {
        sessionId: s.id,
        status: "interrupted",
      });
    }
  }

  // ── 快速开始 + 自主应答路由（2026-08-21 群聊化改造） ────

  /**
   * 快速开始（零设置入口）：一句话/一个问题/一篇论文 → 自动建场 + 初始
   * 召集 2-3 位相关角色 + 路由器接手第一轮。fire-and-forget 接力，
   * 返回的 session 已含用户首条消息；后续进展全走事件。
   */
  async quickStart(opts: {
    text: string;
    topicItemId?: number;
    /** 召集/路由参考用的富上下文（融合 Stage 2 T2.2：chat 升级流传入聊天
     *  尾段）；缺省用 text 本身 */
    seedText?: string;
  }): Promise<DiscussionSession> {
    await discussionStore.initialize();
    const text = opts.text.trim();
    if (!text) throw new Error("quickStart requires non-empty text");
    const id = `disc_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const session = await discussionStore.createSession({
      id,
      title: text.slice(0, 60),
      topicItemId: opts.topicItemId,
      topicText: text,
      participants: [],
      facilitatorSoulId: "discussion-facilitator",
    });
    const room = this.getRoom(id, session.turnState.turnIndexSeq);
    const turnIndex = ++room.turnIndexSeq;
    const userMsg = await discussionStore.addMessage({
      sessionId: id,
      soulId: USER_SOUL_ID,
      role: "user",
      content: text,
      turnIndex,
    });
    agentEvents.emit(DISCUSSION_EVENTS.MESSAGE_SAVED, {
      sessionId: id,
      message: userMsg,
    });

    // 召集期可见化（2026-08-21 用户现场反馈"点了开始毫无动静"）：用户消息
    // 落地到加入播报之间隔着一次 ≤120s 的召集 LLM 调用，此前这段零反馈。
    // RPC 返回前先落 running 态——UI 据 running + 空名单渲染"正在召集…"占位。
    await discussionStore.updateSession(id, { status: "running" });
    agentEvents.emit(DISCUSSION_EVENTS.STATUS_CHANGE, {
      sessionId: id,
      status: "running",
    });

    // 召集 + 路由移出 RPC 关键路径：bridge 请求默认超时仅 10s，而 LLM 召集
    // 调用可达 120s——在 RPC 内 await 必然超时（症状：点击开始后毫无动作）。
    // RPC 在用户消息落库后立即返回；召集播报/首轮流言全走事件推进。
    this.finishQuickStart(id, opts.seedText?.trim() || text).catch(async (e) => {
      logError(`[Discussion] quickStart convocation failed: ${e}`);
      // 失败可见化（fallback 原则）：召集链的兜底全部失效时，把真实错误落
      // 成 error 消息并回到 paused——用户必须看到原因，而不是永远等
      try {
        const s = await discussionStore.getSession(id);
        if (s) {
          await this.saveErrorMessage(
            s,
            getString("discussion-convocation-failed", {
              args: { reason: String((e as any)?.message ?? e) },
            }),
          );
        }
        await discussionStore.updateSession(id, { status: "paused" });
        agentEvents.emit(DISCUSSION_EVENTS.STATUS_CHANGE, {
          sessionId: id,
          status: "paused",
        });
      } catch {
        /* 收尾自身失败——logError 已有记录 */
      }
    });
    return (await discussionStore.getSession(id))!;
  }

  /**
   * 聊天 → 讨论升级（融合 Stage 2 T2.2，2026-08-21 裁决：立即开局）。
   * 读取聊天记录：首条用户消息作为讨论开场与标题，最近 8 轮交流（钳制
   * 2000 字符）作为 seedText 供召集/路由参考，锚定条目取自会话 context
   * .itemId——全程确定性组装（无 LLM 前置调用），RPC 秒回；召集与首轮
   * 走 quickStart 的 fire-and-forget 接力。
   */
  async createFromChat(opts: {
    chatSessionId: string;
  }): Promise<DiscussionSession> {
    await discussionStore.initialize();
    const chatSession = await getChatSession(opts.chatSessionId);
    if (!chatSession) {
      throw new Error("chat session not found (empty chats cannot upgrade)");
    }
    const messages = await getChatMessages(opts.chatSessionId, 30);
    const firstUser = messages.find((m) => m.role === "user")?.content?.trim();
    if (!firstUser) {
      throw new Error("chat session has no user messages to seed a discussion");
    }
    const seedText = messages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .slice(-8)
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
      .join("\n")
      .slice(-2000);
    const context = chatSession.context as
      | { itemId?: unknown }
      | null
      | undefined;
    const topicItemId =
      typeof context?.itemId === "number" ? context.itemId : undefined;
    return this.quickStart({
      text: firstUser,
      topicItemId,
      seedText,
    });
  }

  /** quickStart 的慢速后半段：召集 → 播报 → 路由第一轮（全部事件驱动） */
  private async finishQuickStart(sessionId: string, seedText: string): Promise<void> {
    // 步骤遥测（discussion.* 前缀，Debug Output 可搜）：召集链哪一步停摆
    // 一目了然——2026-08-21 用户现场"持续 Convening 无结果"定位用
    logInfo("discussion.convoke.start", { sessionId });
    const { picked: convoked, error: convokeError } = await this.convokeInitial(
      seedText,
    );
    logInfo("discussion.convoke.picked", {
      sessionId,
      souls: convoked.join(","),
      error: convokeError ?? undefined,
    });
    const fresh = await discussionStore.getSession(sessionId);
    if (!fresh) return; // 用户已删除
    // 错误先落（时间序诚实）：召集 LLM 失败必现红字，再降级默认搭档
    if (convokeError) {
      await this.saveErrorMessage(
        fresh,
        getString("discussion-convoke-degraded", {
          args: { reason: convokeError },
        }),
      );
    }
    await discussionStore.updateSession(sessionId, { participants: convoked });
    const names = convoked
      .map((sid) => this.soulName(sid))
      .join(getString("discussion-name-separator"));
    await this.saveSystemMessage(
      fresh,
      getString("discussion-quickstart-convoked", { args: { names } }),
    );
    logInfo("discussion.convoke.broadcast", { sessionId, names });
    await this.routeNextTurn(sessionId);
  }

  /** 初始召集（LLM 选人 + 现场造人 + 默认搭档兜底）。错误经返回值携带——
   *  调用方负责落可见错误消息（不静默兜底，2026-08-22 用户裁决） */
  private async convokeInitial(
    seedText: string,
  ): Promise<{ picked: string[]; error: string | null }> {
    const pool = SoulManager.listVisibleSouls();
    const poolText = pool
      .slice(0, 20)
      .map((sc) => `${sc.id} | ${sc.name} | ${(sc.personality ?? "").slice(0, 80)}`)
      .join("\n");
    let picked: string[] = [];
    let error: string | null = null;
    try {
      const { content: raw, error: llmError } = await this.facilitatorOneShot(
        `${seedText}

${poolText}`,
        getString("discussion-convoke-prompt"),
      );
      if (llmError) error = llmError;
      if (raw) {
        const result = parseConvokeResult(raw);
        if (result) {
          const valid = new Set(pool.map((sc) => sc.id));
          picked = result.pick.filter((id) => valid.has(id)).slice(0, 3);
          // 现场造人：池子没人对口时 LLM 给人设草稿 → 落库可复用（上限 2 位）
          for (const draft of result.create.slice(0, 2)) {
            if (picked.length >= 3) break;
            picked.push(await this.createGuestSoul(draft));
          }
        } else if (!error) {
          error = "unparseable convocation output";
        }
      }
    } catch (e) {
      error = String((e as any)?.message ?? e);
    }
    if (picked.length === 0) {
      picked = ["peer-reviewer", "lab-senior"].filter((id) =>
        pool.some((sc) => sc.id === id),
      );
    }
    if (picked.length === 0) {
      picked = pool.slice(0, 2).map((sc) => sc.id);
    }
    return { picked, error };
  }

  /** 现场造人：guest- 前缀落库（addCustomSoul，跨讨论可复用），永不 throw */
  private async createGuestSoul(draft: GuestSoulDraft): Promise<string> {
    const id = `guest-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    try {
      await SoulManager.addCustomSoul({
        id,
        name: draft.name,
        personality: draft.personality,
        isPreset: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    } catch (e) {
      Zotero.debug(
        `[Discussion] guest soul persist failed (in-memory only): ${e}`,
      );
    }
    return id;
  }

  /**
   * 自主应答路由（群聊模型核心）：每条消息落地后由路由器裁决
   * reply（某在场角色想说话）/ join（话题转向，从角色池拉新人并发言）/
   * silent（没人想接——等你插话）。路由器不可用时降级纯算法轮转（决策 6
   * 混合原则的推广）。
   */
  async routeNextTurn(sessionId: string): Promise<void> {
    // 容忍已删会话：本方法跑在 fire-and-forget 链里（轮末/插话/恢复），
    // 用户删除讨论后链还在飞——静默退出而非 throw（requireSession 的
    // "not found" 属预期竞态，不是错误）
    const session = await discussionStore.getSession(sessionId);
    if (!session) return;
    const room = this.getRoom(sessionId, session.turnState.turnIndexSeq);
    if (
      room.running ||
      room.routing ||
      room.intervening ||
      session.status === "ended" ||
      session.participants.length === 0
    ) {
      logInfo("discussion.route.skip", {
        sessionId,
        reason: room.running
          ? "running"
          : room.routing
            ? "routing"
            : session.status === "ended"
              ? "ended"
              : "empty_participants",
      });
      return;
    }
    // routing 标志贯穿整个路由 LLM 等待期：期间触发的一切 routeNextTurn
    // （插话/自动流动/召集收尾）在入口被挡，防止 TOCTOU 双 dispatch
    room.routing = true;
    try {
      await this.routeNextTurnLocked(sessionId, session);
    } finally {
      room.routing = false;
    }
  }

  private async routeNextTurnLocked(
    sessionId: string,
    session: DiscussionSession,
  ): Promise<void> {
    const room = this.getRoom(sessionId, session.turnState.turnIndexSeq);
    // 上下文：转写尾部 + 在场名单 + 候选池（未入场的可见 souls，≤12）
    const messages = await discussionStore.getMessages(sessionId, 40);
    const tail = buildTranscriptHistory(
      messages,
      "__nobody__",
      (id) => this.soulName(id),
      getString("discussion-user-label"),
    )
      .map((m) => m.content)
      .join("\n\n");
    // roster 必须带 id | 名字对照：转写前缀是显示名，而 decision.speaker
    // 要校验的是 id——没有对照表 LLM 只能猜（自定义角色必猜不中，全部
    // 降级 silent；2026-08-23 审计 P0-2）
    const roster = session.participants
      .map((p) => `${p} | ${this.soulName(p)}`)
      .join(getString("discussion-name-separator"));
    const pool = SoulManager.listVisibleSouls()
      .filter((sc) => !session.participants.includes(sc.id))
      .slice(0, 12)
      .map((sc) => `${sc.id} | ${sc.name} | ${(sc.personality ?? "").slice(0, 80)}`)
      .join("\n");

    let speaker: string | null = null;
    logInfo("discussion.route.llm_start", { sessionId });
    const { content: raw, error: routerError } = await this.facilitatorOneShot(
      tail,
      getString("discussion-router-decide", {
        args: { roster, pool: pool || "-" },
      }),
    );
    logInfo("discussion.route.llm_done", {
      sessionId,
      ok: raw ? true : false,
      error: routerError ?? undefined,
    });
    const fresh = await discussionStore.getSession(sessionId);
    if (!fresh) return;

    if (!raw) {
      // 路由器不可用：先落红字真实原因，再降级算法轮转（讨论不死但可诊断）
      if (routerError) {
        await this.saveErrorMessage(
          fresh,
          getString("discussion-router-degraded", {
            args: { reason: routerError },
          }),
        );
      }
      await this.proceed(sessionId).catch(() => {});
      return;
    }
    const decision = parseRouterDecision(raw);
    // 裁决的 speaker/joinSoul 先归一化（精确 id > 忽略大小写 > 显示名）：
    // roster 是「id | 名字」对照表，LLM 回显展示名是高频形态——不归一则
    // 有效裁决全部落空成冷场（2026-08-24 协议失配批）
    const resolvedSpeaker = resolveRouterSpeaker(
      decision.speaker,
      fresh.participants,
      (id) => this.soulName(id),
    );
    if (decision.action === "join") {
      let joinId: string | null = null;
      let isNewFace = false;
      if (decision.joinSoul) {
        const joinResolved = resolveRouterSpeaker(
          decision.joinSoul,
          SoulManager.listVisibleSouls().map((sc) => sc.id),
          (id) => this.soulName(id),
        );
        if (joinResolved && !fresh.participants.includes(joinResolved)) {
          joinId = joinResolved;
        }
      } else if (decision.joinCreate) {
        // 现场造人：话题转向且池中无人对口 → 按人设草稿直接造一位
        joinId = await this.createGuestSoul(decision.joinCreate);
        isNewFace = true;
      }
      if (joinId) {
        // 用原子 addParticipant（内部 read-modify-write）避免路由 LLM 等待期
        // 用户通过 addParticipant/removeParticipant 改名单导致的全量覆写覆盖
        const addedSession = await this.addParticipant(sessionId, joinId);
        if (addedSession) {
          await this.saveSystemMessage(
            addedSession,
            getString(
              isNewFace
                ? "discussion-join-announcement-new"
                : "discussion-join-announcement",
              { args: { name: this.soulName(joinId) } },
            ),
          );
        }
        speaker = joinId;
      } else if (resolvedSpeaker) {
        speaker = resolvedSpeaker;
      }
    } else if (decision.action === "reply" && resolvedSpeaker) {
      speaker = resolvedSpeaker;
    }

    // 旁白落库会推进 lastFacilitatorRound——之后的写库必须以此为基底展开，
    // 否则旁白前的旧快照会把刚写的轮次抹回去（与 runTurnLocked 轮末双写同款）
    let base = fresh.turnState;
    if (decision.intervention) {
      // 频率抑制（2026-08-23 用户裁决）：距上次旁白 <3 轮直接丢弃，防路由
      // 器爱上旁白把消息流变啰嗦；用户点「主持人介入」不受此限（另一路径）
      const since = base.roundIndex - (base.lastFacilitatorRound ?? -Infinity);
      if (since >= FACILITATOR_ASIDE_MIN_GAP_ROUNDS) {
        const withMsg = await discussionStore.getSession(sessionId);
        if (withMsg) {
          await this.saveFacilitatorMessage(withMsg, decision.intervention, "intervention");
          const withAside = {
            ...withMsg.turnState,
            lastFacilitatorRound: withMsg.turnState.roundIndex,
            turnIndexSeq: room.turnIndexSeq,
          };
          await discussionStore.updateSession(sessionId, {
            turnState: withAside,
          });
          base = withAside;
        }
      }
    }

    if (!speaker) {
      // 裁决没落到任何合法参与者。可能是真实冷场（silent 等你插话），也可
      // 能是输出格式失配——原文摘要留 Debug Output（搜
      // discussion.route.unresolved）即可区分两种情况
      logInfo("discussion.route.unresolved", {
        sessionId,
        action: decision.action,
        said: decision.speaker ?? decision.joinSoul,
        rawHead: raw.slice(0, 240),
      });
      // silent：冷场等你；连续 silent 计数供 UI 提示
      await discussionStore.updateSession(sessionId, {
        status: "paused",
        turnState: {
          ...base,
          consecutiveSilent: (base.consecutiveSilent ?? 0) + 1,
        },
      });
      agentEvents.emit(DISCUSSION_EVENTS.STATUS_CHANGE, {
        sessionId,
        status: "paused",
      });
      // 后台通知：首次冷场（等用户输入）——讨论可能在别的页面/窗口跑着
      if ((base.consecutiveSilent ?? 0) === 0) {
        this.notifyBackground(
          getString("discussion-notify-silent-title"),
          getString("discussion-notify-silent-body", {
            args: { title: fresh.title },
          }),
        );
      }
      return;
    }
    await discussionStore.updateSession(sessionId, {
      turnState: { ...base, consecutiveSilent: 0 },
    });
    logInfo("discussion.turn.dispatch", { sessionId, speaker });
    this.runTurn(sessionId, speaker).catch((e) => {
      logError(`[Discussion] routed turn crashed: ${e}`);
    });
  }

  /**
   * 从 interrupted 恢复（用户点"继续"）。幂等化不 throw：running = 本来就在
   * 进行（陈旧 banner 竞态）、idle/ended = 无可恢复的活轮——一律原样返回
   * 真实会话让 UI 自校正（修复现场：Cannot resume from status running/ended
   * 未捕获拒绝）。自动流动的讨论恢复即续流，不再要求用户多点一次继续。
   */
  async resume(sessionId: string): Promise<DiscussionSession> {
    const session = await this.requireSession(sessionId);
    if (session.status !== "interrupted" && session.status !== "paused") {
      return session;
    }
    await discussionStore.updateSession(sessionId, { status: "paused" });
    agentEvents.emit(DISCUSSION_EVENTS.STATUS_CHANGE, {
      sessionId,
      status: "paused",
    });
    if (session.turnState.autoAdvance && session.participants.length > 0) {
      this.routeNextTurn(sessionId).catch((e) => {
        logError(`[Discussion] resume routing failed: ${e}`);
      });
    } else if (
      session.participants.length === 0 &&
      session.topicText?.trim()
    ) {
      // 召集期被中断（quickStart 已落 running 但召集未完成）：重启召集链
      // 而非死等——topicText 即原始种子（2026-08-21 running 态提前后补）
      this.finishQuickStart(sessionId, session.topicText).catch((e) => {
        logError(`[Discussion] resume convocation failed: ${e}`);
      });
    }
    return (await discussionStore.getSession(sessionId))!;
  }

  // ── Turn execution ──────────────────────────────────────

  /**
   * 推进一轮发言。立即返回（write-ahead 后），turn 异步执行，进展走事件。
   * @param overrideSpeaker 用户指定发言者（暂停点"指定某人发言"）
   */
  async proceed(
    sessionId: string,
    overrideSpeaker?: string,
  ): Promise<{ accepted: boolean; speaker?: string; reason?: string }> {
    const session = await this.requireSession(sessionId);
    const room = this.getRoom(sessionId, session.turnState.turnIndexSeq);
    if (room.intervening) {
      return { accepted: false, reason: "intervening" };
    }
    if (room.running) {
      return { accepted: false, reason: "already_running" };
    }
    if (session.status === "ended") {
      return { accepted: false, reason: "ended" };
    }

    // 选人：用户指定 > write-ahead 恢复值 > 算法
    // nextSpeaker 只在中断（write-ahead 已写、turn 未完成）时存在——
    // 恢复后的第一轮优先让被打断的发言者重讲（压测场景 4 的保真度条款）
    let speaker: string | null = overrideSpeaker ?? session.turnState.nextSpeaker ?? null;
    if (!speaker) {
      const counts = await discussionStore.getMessageCountsBySoul(sessionId);
      speaker = selectNextSpeakerPure(session.participants, counts, {
        avoidSoulId: session.turnState.pausedOn,
        mutedSouls: session.turnState.failedSouls,
      });
    }
    if (!speaker) {
      return { accepted: false, reason: "no_participants" };
    }
    if (!session.participants.includes(speaker)) {
      return { accepted: false, reason: "not_participant" };
    }

    // 手动推进（继续/指定人/恢复）= 用户参与 → 清零自动连转计数
    if (session.turnState.autoTurnsStreak) {
      await discussionStore.updateSession(sessionId, {
        turnState: { ...session.turnState, autoTurnsStreak: 0 },
      });
    }
    // fire-and-forget：调用方（RPC）立即拿到回执，turn 进度走事件
    this.runTurn(sessionId, speaker).catch((e) => {
      logError(`[Discussion] runTurn crashed unexpectedly: ${e}`);
    });
    return { accepted: true, speaker };
  }

  private async runTurn(sessionId: string, speakerSoulId: string): Promise<void> {
    const room = this.getRoom(sessionId);
    // 入口自查（2026-08-23 审计 P1-4）：dispatch 侧（proceed/routeNextTurn）
    // 的检查与真正置位之间隔着 LLM 等待窗口，TOCTOU 放行的第二个 runTurn
    // 在这里被挡——不会与排队中的第一个 turn 叠轮
    if (room.running) {
      logInfo("discussion.turn.skip", {
        sessionId,
        speaker: speakerSoulId,
        reason: "already_running",
      });
      return;
    }
    // 先占位（isRunning 守卫防停顿/排队期被重复推进），再停顿再排队
    room.running = true;
    // 思考停顿：1.5~3.5s 随机（拟人节奏——轮与轮之间的"在想"间隙）。
    // 停顿在全局锁之外（多场讨论的间隙不叠加）；期间可被取消。
    const pauseMs = 1500 + Math.random() * 2000;
    await new Promise((r) => setTimeout(r, pauseMs));
    if (room.cancelTurnRequested) {
      // 停顿期被取消：不进入执行，直接落 paused
      room.cancelTurnRequested = false;
      room.running = false;
      await discussionStore.updateSession(sessionId, { status: "paused" });
      agentEvents.emit(DISCUSSION_EVENTS.STATUS_CHANGE, {
        sessionId,
        status: "paused",
      });
      return;
    }
    return this.serialize(() => this.runTurnLocked(sessionId, speakerSoulId));
  }

  private async runTurnLocked(sessionId: string, speakerSoulId: string): Promise<void> {
    const session = await this.requireSession(sessionId);
    const room = this.getRoom(sessionId, session.turnState.turnIndexSeq);
    room.running = true;

    // 排队等待全局锁期间复查（2026-08-23 审计 P1-6）：用户在等待期点的
    // 取消/停止不能被吞——取消落 paused、停止落 ended，不再进入执行
    // （原实现无条件清 cancelTurnRequested 后照常 execute，结束后还多
    // 落一条发言）
    if (room.cancelTurnRequested || room.stopRequested) {
      const status: DiscussionStatus = room.stopRequested ? "ended" : "paused";
      room.cancelTurnRequested = false;
      room.stopRequested = false;
      room.running = false;
      await discussionStore.updateSession(sessionId, { status });
      agentEvents.emit(DISCUSSION_EVENTS.STATUS_CHANGE, { sessionId, status });
      return;
    }
    room.cancelTurnRequested = false;

    const turnIndex = ++room.turnIndexSeq;
    const phase = session.turnState.phase;

    // write-ahead：execute 前落库（崩溃恢复阻断项）
    const turnState: DiscussionTurnState = {
      ...session.turnState,
      nextSpeaker: speakerSoulId,
      turnIndexSeq: room.turnIndexSeq,
    };
    await discussionStore.updateSession(sessionId, {
      status: "running",
      turnState,
    });
    agentEvents.emit(DISCUSSION_EVENTS.STATUS_CHANGE, {
      sessionId,
      status: "running",
    });
    agentEvents.emit(DISCUSSION_EVENTS.SPEAKER_START, {
      sessionId,
      soulId: speakerSoulId,
      turnIndex,
      phase,
      roundIndex: session.turnState.roundIndex,
    } satisfies DiscussionSpeakerStartPayload);
    logInfo("discussion.turn.execute", {
      sessionId,
      speaker: speakerSoulId,
      turnIndex,
    });

    let outcome: "completed" | "error" | "cancelled" = "error";
    let errorMessage: string | undefined;
    let savedMessage: DiscussionMessage | null = null;

    try {
      const engine = agentEngineFactory.create(sessionId);
      room.currentEngine = engine;

      const history = await this.buildHistory(sessionId, speakerSoulId);
      const result = await engine.execute({
        message: getString("discussion-turn-trigger", {
          args: { round: String(session.turnState.roundIndex + 1) },
        }),
        soulId: speakerSoulId,
        mode: "agent",
        conversationHistory: history,
        customInstructions: this.buildCustomInstructions(session, phase),
        context: {
          sessionId,
          traceId: `${sessionId}:turn${turnIndex}`,
          ...(session.topicItemId ? { itemId: session.topicItemId } : {}),
        },
        feature: "discussion",
        idleTimeoutMs: DISCUSSION_IDLE_TIMEOUT_MS,
        // 融合 Stage 2 T2.4：回合进度（status/tools）——聊天面的 iteration
        // 进度走 sendMessage ctx 回调而非总线（讨论回合此前零 iteration
        // 事件），此处补回调并经 TURN_PROGRESS 广播供看板舞台消费。
        // thinking 不转发（讨论流有自身消息面；控制体积）。
        onIteration: (iteration, info) => {
          agentEvents.emit(DISCUSSION_EVENTS.TURN_PROGRESS, {
            sessionId,
            soulId: speakerSoulId,
            turnIndex,
            iteration,
            status: info.status,
            tools: info.tools,
            compaction: info.compaction,
          });
        },
        onToolApproval: (toolId, argsSummary, approvalId) => {
          this.handleApprovalRequest(sessionId, toolId, argsSummary, approvalId);
        },
        // onSteering：插话在 steer() 直通 engine 队列，无需轮询回调
      });

      if (result.cancelled) {
        outcome = "cancelled";
      } else if (result.error) {
        outcome = "error";
        errorMessage = result.error;
      } else if (result.content && result.content.trim().length > 0) {
        outcome = "completed";
        savedMessage = await discussionStore.addMessage({
          sessionId,
          soulId: speakerSoulId,
          role: "assistant",
          content: result.content,
          turnIndex,
          metadata: {
            model: result.modelId,
            tokens: result.usage,
            timeline: this.buildTimeline(result),
            phase,
          },
        });
        agentEvents.emit(DISCUSSION_EVENTS.MESSAGE_SAVED, {
          sessionId,
          message: savedMessage,
        });
      } else {
        // 空内容按错误处理（不落空发言）
        outcome = "error";
        errorMessage = "empty response";
      }
    } catch (e: any) {
      outcome = "error";
      errorMessage = e?.message ?? String(e);
    } finally {
      room.currentEngine = null;
      room.running = false;
    }

    // ── Turn 后处理：失败跳过 / 取消不落库 / 状态推进 ──
    // 重新读库合并（saveErrorMessage 已推进 seq；必须用执行后 fresh，避免旧快照 turnIndexSeq）
    const fresh = await discussionStore.getSession(sessionId);
    if (outcome === "error" && fresh) {
      // 失败计入 failedSouls（selectNextSpeakerPure 会跳过，阶段切换清空）
      // ——但合并基于执行后新读的 turnState（见下），不能在这里用 execute
      // 前的旧 session 回写：execute 期间用户插话清零的计数、拨的开关会
      // 被旧值覆盖回去（2026-08-23 审计 P1-7）
      await this.saveErrorMessage(
        fresh,
        getString("discussion-turn-skipped", {
          args: { name: this.soulName(speakerSoulId), reason: errorMessage ?? "unknown" },
        }),
      );
      agentEvents.emit(DISCUSSION_EVENTS.TURN_ERROR, {
        sessionId,
        soulId: speakerSoulId,
        errorMessage,
      });
    }

    const ended = room.stopRequested || (fresh?.status ?? session.status) === "ended";
    const nextStatus = ended ? "ended" : "paused";
    // 自动流动连转计数必须并入下面这一次写入：若单独二次 updateSession 且
    // 展开本轮执行前的 fresh 快照，json_patch 键级合并会把 roundIndex+1 /
    // nextSpeaker:null / pausedOn / failedSouls 全部回滚（复审 2026-08-24
    // P0：每完成一轮自动流动就回退一次，digest 与旁白频率抑制随之失灵）
    const isAutoFlow =
      outcome === "completed" && !ended && fresh?.turnState.autoAdvance === true;
    if (fresh) {
      const failedSouls =
        outcome === "error" && fresh.status !== "ended"
          ? fresh.turnState.failedSouls.includes(speakerSoulId)
            ? fresh.turnState.failedSouls
            : [...fresh.turnState.failedSouls, speakerSoulId]
          : fresh.turnState.failedSouls;
      const autoStreak = isAutoFlow
        ? (fresh.turnState.autoTurnsStreak ?? 0) + 1
        : undefined;
      const nextTurnState: DiscussionTurnState = {
        ...fresh.turnState,
        failedSouls,
        phase,
        roundIndex: outcome === "completed" ? fresh.turnState.roundIndex + 1 : fresh.turnState.roundIndex,
        pausedOn: speakerSoulId,
        // null 而非 undefined：json_patch 落库时 undefined 键被 stringify
        // 丢弃、旧值清不掉（审计 P0-3——残留会让逐步模式「继续」永远
        // 选中同一人）；null 才按 RFC 7396 删键
        nextSpeaker: null,
        turnIndexSeq: Math.max(fresh.turnState.turnIndexSeq, room.turnIndexSeq),
        ...(autoStreak !== undefined ? { autoTurnsStreak: autoStreak } : {}),
      };
      await discussionStore.updateSession(sessionId, {
        status: nextStatus,
        turnState: nextTurnState,
      });
      // 轮次边界：纪要式压缩（批次 2；fire-and-forget，失败静默——digest 缺席
      // 只是回到全量历史，不是错误面）
      if (outcome === "completed" && !ended) {
        this.maybeCompactDigest(sessionId, nextTurnState).catch((e) => {
          Zotero.debug(`[Discussion] digest compaction skipped: ${e}`);
        });
      }
    }
    // ended 已落库：清掉 stop 标志（房间可能复用，不能让陈旧 stop 把
    // 后续新开的轮次直接判死）
    room.stopRequested = false;
    agentEvents.emit(DISCUSSION_EVENTS.SPEAKER_END, {
      sessionId,
      soulId: speakerSoulId,
      turnIndex,
      outcome,
      errorMessage,
    });
    agentEvents.emit(DISCUSSION_EVENTS.STATUS_CHANGE, {
      sessionId,
      status: nextStatus,
    });

    // 自动流动（群聊模型默认）：开关开启时由路由器接管下一轮——角色自主
    // 决定是否接话 / 拉新人 / 冷场等你；关开关 = 逐步模式（暂停点等你点继续）。
    // 防失控上限：路由器连续 reply 会无限烧 token——连续 MAX_AUTO_TURNS 轮
    // 无用户参与即强制暂停（状态已 paused，"等待你"）
    if (
      isAutoFlow &&
      fresh &&
      (fresh.turnState.autoTurnsStreak ?? 0) + 1 < MAX_AUTO_TURNS
    ) {
      this.routeNextTurn(sessionId).catch((e) => {
        logError(`[Discussion] auto-flow routing failed: ${e}`);
      });
    }
  }

  // ── Facilitator LLM（批次 2：介入 / 纪要压缩 / 总结） ────

  /**
   * 主持人一次性 LLM 调用（CrossSoulValidator 模式：隔离 engine + 空历史 +
   * 超时竞速）。绝不 throw；失败经返回值携带**真实原因**（2026-08-22 用户
   * 裁决：不静默兜底——调用方必须把 error 落成可见错误消息后再降级）。
   *
   * 可恢复错误自动重试 ≤2 次（2026-08-23 用户裁决：空响应/超时/网络抖动
   * 不该一次就废掉召集/路由/纪要；AgentExecutionLoop 的发言轮本就有
   * MAX_RETRIES=3，这里补齐主持人侧）。重试期间仍受全局执行锁保护。
   */
  private async facilitatorOneShot(
    message: string,
    customInstructions: string,
  ): Promise<{ content: string | null; error: string | null }> {
    const { AgentEngine: AgentEngineClass } = await import("../agent/AgentEngine");
    const MAX_ONE_SHOT_ATTEMPTS = 3; // 1 + 2 retries
    for (let attempt = 1; attempt <= MAX_ONE_SHOT_ATTEMPTS; attempt++) {
      const engine = new AgentEngineClass();
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      let timedOut = false;
      try {
        // 进全局锁：隔离 engine 与任何在场发言轮并发同样踩全局态
        const result = await this.serialize(() =>
          Promise.race([
            engine.execute({
              message,
              soulId: "discussion-facilitator",
              conversationHistory: [],
              customInstructions,
              context: { traceId: "discussion-facilitator" },
              feature: "discussion",
              disableVerification: true,
              idleTimeoutMs: FACILITATOR_TIMEOUT_MS,
            }),
            new Promise<never>((_, reject) => {
              timeoutHandle = setTimeout(() => {
                // 必须先取消底层 execute 再放弃等待（审计 P1-5）：race reject
                // 后全局锁已放行下一个任务，不取消的话这次泄漏的调用会与
                // 后续发言轮并发踩 provider registry 全局态
                engine.cancelExecution();
                timedOut = true;
                reject(new Error(`facilitator timeout (${FACILITATOR_TIMEOUT_MS / 1000}s)`));
              }, FACILITATOR_TIMEOUT_MS);
            }),
          ]),
        );
        if (result?.error) {
          if (attempt < MAX_ONE_SHOT_ATTEMPTS && isRecoverableError(new Error(result.error))) {
            await this.retryDelay(result.error, attempt);
            continue;
          }
          return { content: null, error: String(result.error) };
        }
        if (result?.cancelled) {
          return { content: null, error: "cancelled" };
        }
        const content = (result?.content ?? "").trim();
        return content.length > 0
          ? { content, error: null }
          : { content: null, error: "empty response" };
      } catch (e) {
        const err = new Error(String((e as any)?.message ?? e));
        if (
          attempt < MAX_ONE_SHOT_ATTEMPTS &&
          (timedOut || isRecoverableError(err))
        ) {
          await this.retryDelay(err.message, attempt);
          continue;
        }
        return { content: null, error: err.message };
      } finally {
        if (timeoutHandle) clearTimeout(timeoutHandle);
      }
    }
    return { content: null, error: "retries exhausted" };
  }

  /** 可恢复错误的重试间隔（AgentExecutionLoop 同款退避；可被取消打断） */
  private async retryDelay(reason: string, attempt: number): Promise<void> {
    const waitMs = getRetryDelay({ message: reason }, attempt);
    logInfo("discussion.facilitator.retry", { attempt, waitMs, reason });
    const steps = Math.ceil(waitMs / 1000);
    for (let s = 0; s < steps; s++) {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  /**
   * 主持人介入（决策 6 的 LLM 路径：用户点名 / 停滞提示后触发）。
   * 输出结构化决策 {nextSpeaker?, intervention, suggestedPhaseTransition?}：
   * - intervention → 落库为 facilitator assistant 消息（右栏预览 + 消息流带
   *   prose 渲染，与模板播报的 system 形态区分）
   * - suggestedPhaseTransition ≠ 当前阶段 → 自动转场（模板播报 + 事件）
   * - 失败降级：system 提示"主持人暂不可用"，讨论继续纯算法推进
   */
  async requestIntervention(sessionId: string): Promise<{
    ok: boolean;
    decision?: import("./discussionPure").FacilitatorDecision;
  }> {
    const session = await this.requireSession(sessionId);
    const room = this.getRoom(sessionId);
    if (this.isRunning(sessionId) || room.routing || room.intervening) {
      return { ok: false };
    }
    room.intervening = true;
    try {
      const messages = await discussionStore.getMessages(sessionId, HISTORY_LIMIT);
      const transcript = buildTranscriptHistory(
        messages,
        "__nobody__",
        (id) => this.soulName(id),
        getString("discussion-user-label"),
      )
        .map((m) => m.content)
        .join("\n\n");
      const names = session.participants
        .map((p) => `${this.soulName(p)} (${p})`)
        .join(getString("discussion-name-separator"));

      const { content: raw, error: interventionError } =
        await this.facilitatorOneShot(
          transcript,
          [
            getString("discussion-facilitator-framing", { args: { names } }),
            getString("discussion-facilitator-decide"),
          ].join("\n\n"),
        );
      const fresh = await discussionStore.getSession(sessionId);
      if (!fresh) return { ok: false };

      if (!raw) {
        await this.saveSystemMessage(
          fresh,
          getString("discussion-intervention-failed", {
            args: { reason: interventionError ?? "unknown" },
          }),
        );
        return { ok: false };
      }
      const decision = parseFacilitatorDecision(raw);
      if (decision.intervention) {
        await this.saveFacilitatorMessage(fresh, decision.intervention, "intervention");
      }
      await discussionStore.updateSession(sessionId, {
        turnState: {
          ...fresh.turnState,
          lastInterventionRound: fresh.turnState.roundIndex,
          // 用户点介入不受频率抑制，但同样重置旁白计数（旁白确实发生了）
          lastFacilitatorRound: fresh.turnState.roundIndex,
        },
      });
      if (
        decision.suggestedPhaseTransition &&
        decision.suggestedPhaseTransition !== fresh.turnState.phase
      ) {
        await this.transitionPhase(sessionId, decision.suggestedPhaseTransition);
      }
      agentEvents.emit(DISCUSSION_EVENTS.STATUS_CHANGE, {
        sessionId,
        status: fresh.status,
      });
      // 软点将（2026-08-23 用户裁决「可指定，也可参与者自由发挥」）：主持
      // 人给了建议人且该人就在场时，自动推进一轮指定发言；没给建议或人不在
      // 场则只发引导语，节奏交还路由器/用户。proceed 自带 running/ended 守卫
      if (
        decision.nextSpeaker &&
        fresh.participants.includes(decision.nextSpeaker) &&
        fresh.status !== "ended"
      ) {
        await this.proceed(sessionId, decision.nextSpeaker);
      }
      return { ok: true, decision };
    } finally {
      room.intervening = false;
    }
  }

  /**
   * 纪要式压缩：距上次快照 ≥ digestInterval(participants) 轮时，把全量转写
   * 压成带版本号的确定性快照（turnState.digest*）。快照只在轮次边界整体替换
   * （压测场景 6），构建历史时 [快照] + 覆盖线之后原文。
   */
  private async maybeCompactDigest(
    sessionId: string,
    turnState: DiscussionTurnState,
  ): Promise<void> {
    const session = await discussionStore.getSession(sessionId);
    if (!session || session.participants.length < 2) return;
    const interval = digestInterval(session.participants.length);
    const sinceDigest = turnState.roundIndex - (turnState.lastDigestRound ?? 0);
    if (sinceDigest < interval) return;
    // 覆盖线：当前已有快照则只压缩新增部分（快照 + 新增原文 → 新快照）
    const messages = await discussionStore.getMessages(sessionId, HISTORY_LIMIT);
    const maxTurnIndex = messages.reduce((mx, m) => Math.max(mx, m.turnIndex), 0);
    const transcript = buildTranscriptHistory(
      messages,
      "__nobody__",
      (id) => this.soulName(id),
      getString("discussion-user-label"),
    )
      .map((m) => m.content)
      .join("\n\n");
    const { content: raw } = await this.facilitatorOneShot(
      transcript,
      getString("discussion-digest-prompt"),
    );
    if (!raw) return; // 压缩失败：保持旧快照（或无快照）——内部优化非错误面
    const fresh = await discussionStore.getSession(sessionId);
    if (!fresh) return;
    const version = fresh.turnState.digestVersion + 1;
    const digestText = `[${
      getString("discussion-digest-header")
    } v${version}]\n${raw}`;
    await discussionStore.updateSession(sessionId, {
      turnState: {
        ...fresh.turnState,
        digest: digestText,
        digestVersion: version,
        digestCoveredTurnIndex: maxTurnIndex,
        lastDigestRound: fresh.turnState.roundIndex,
      },
    });
  }

  /**
   * Summary 纪要生成（决策 7 收敛阶段的产出物）：facilitator 全量转写 →
   * markdown 纪要（关键问题/分歧点/待验证假设/立场摘要），存 session.summary
   * + 落库为 facilitator 消息。批次 3 在此之上接 Zotero 附注导出。
   */
  async generateSummary(sessionId: string): Promise<{
    ok: boolean;
    summary?: string;
    /** 失败真实原因（UI 通知拼显，不静默兜底） */
    error?: string;
  }> {
    const session = await this.requireSession(sessionId);
    // 运行中一律拒绝：隔离 facilitator engine 与 session engine 并发 execute
    // 会踩 provider registry / 权限栈全局态（压测场景 1 串行硬约束）
    if (this.isRunning(sessionId)) {
      return { ok: false, error: "a turn is still running" };
    }
    const messages = await discussionStore.getMessages(sessionId, HISTORY_LIMIT);
    const transcript = buildTranscriptHistory(
      messages,
      "__nobody__",
      (id) => this.soulName(id),
      getString("discussion-user-label"),
    )
      .map((m) => m.content)
      .join("\n\n");
    const { content: raw, error: summaryError } = await this.facilitatorOneShot(
      transcript,
      getString("discussion-summary-prompt"),
    );
    if (!raw) return { ok: false, error: summaryError ?? "unknown" };
    const fresh = await discussionStore.getSession(sessionId);
    if (!fresh) return { ok: false, error: "session deleted" };
    await discussionStore.updateSession(sessionId, { summary: raw });
    await this.saveFacilitatorMessage(fresh, raw, "summary");
    return { ok: true, summary: raw };
  }

  // ── 用户动作 ────────────────────────────────────────────

  /** 用户插话：立即落库；运行中同时 steer 进当前发言（压测场景 2） */
  async interject(sessionId: string, content: string): Promise<{ steered: boolean }> {
    const session = await this.requireSession(sessionId);
    if (!content.trim()) throw new Error("Empty interjection");
    const room = this.getRoom(sessionId, session.turnState.turnIndexSeq);
    const turnIndex = ++room.turnIndexSeq;
    const msg = await discussionStore.addMessage({
      sessionId,
      soulId: USER_SOUL_ID,
      role: "user",
      content: content.trim(),
      turnIndex,
    });
    agentEvents.emit(DISCUSSION_EVENTS.MESSAGE_SAVED, {
      sessionId,
      message: msg,
    });
    let steered = false;
    // 插话 = 用户参与：冷场计数与自动连转计数一并清零（fire-and-forget，
    // 与后续 turn 的 write-ahead 无竞态——runTurn 读库晚于此写）
    const freshSession = await discussionStore.getSession(sessionId);
    if (
      freshSession &&
      ((freshSession.turnState.consecutiveSilent ?? 0) > 0 ||
        (freshSession.turnState.autoTurnsStreak ?? 0) > 0)
    ) {
      await discussionStore.updateSession(sessionId, {
        turnState: {
          ...freshSession.turnState,
          consecutiveSilent: 0,
          autoTurnsStreak: 0,
        },
      });
    }
    if (room.running && room.currentEngine) {
      room.currentEngine.steer({ role: "user", content: content.trim() });
      steered = true;
    } else if (session.turnState.autoAdvance && session.status !== "ended") {
      // 暂停期插话（含冷场 silent 后）：自动流动开启时立即触发路由应答
      this.routeNextTurn(sessionId).catch((e) => {
        logError(`[Discussion] interject routing failed: ${e}`);
      });
    }
    return { steered };
  }

  /** 取消当前发言（讨论继续；三层取消的第一层） */
  async cancelTurn(sessionId: string): Promise<boolean> {
    const room = this.rooms.get(sessionId);
    if (!room || !room.running) return false;
    room.cancelTurnRequested = true;
    room.currentEngine?.cancelExecution();
    return true;
  }

  /** 结束整场讨论（当前发言一并取消；三层取消的第二层） */
  async stop(sessionId: string): Promise<void> {
    const room = this.rooms.get(sessionId);
    const session = await this.requireSession(sessionId);
    if (room) {
      room.stopRequested = true;
      room.currentEngine?.cancelExecution();
    }
    if (!room?.running) {
      // 无活跃 turn：直接落 ended 并清标志（残留的 stopRequested 会把
      // 同房间后续轮次误判为已停止）
      if (room) room.stopRequested = false;
      await discussionStore.updateSession(sessionId, { status: "ended" });
      agentEvents.emit(DISCUSSION_EVENTS.STATUS_CHANGE, {
        sessionId,
        status: "ended",
      });
    }
    // running 时由 runTurn 的后处理落到 ended
  }

  /** 阶段切换（清空禁言名单；facilitator 模板转场消息） */
  async transitionPhase(sessionId: string, to: DiscussionPhase): Promise<void> {
    const session = await this.requireSession(sessionId);
    if (session.turnState.phase === to) return;
    const turnState: DiscussionTurnState = {
      ...session.turnState,
      phase: to,
      failedSouls: [],
    };
    await discussionStore.updateSession(sessionId, { phase: to, turnState });
    agentEvents.emit(DISCUSSION_EVENTS.PHASE_CHANGE, {
      sessionId,
      from: session.turnState.phase,
      to,
    });
    await this.saveSystemMessage(session, getString(PHASE_LABEL_KEY[to]));
  }

  /** 参与者增删（单写者；权重从 DB 推导无需额外处理） */
  async setParticipants(sessionId: string, participants: string[]): Promise<void> {
    const session = await this.requireSession(sessionId);
    if (participants.length < 1) throw new Error("At least 1 participant required");
    await discussionStore.updateSession(sessionId, { participants });
  }

  /**
   * 参与者原子增删（读库-合并-写库，主进程内完成）：UI 侧拿本地旧名单
   * 拼接会覆盖掉路由 join 刚拉进来的人（审计 P2），增删必须以 DB 当前值
   * 为基准。
   */
  async addParticipant(
    sessionId: string,
    soulId: string,
  ): Promise<DiscussionSession | null> {
    const session = await this.requireSession(sessionId);
    if (session.participants.includes(soulId)) return session;
    await discussionStore.updateSession(sessionId, {
      participants: [...session.participants, soulId],
    });
    return discussionStore.getSession(sessionId);
  }

  async removeParticipant(
    sessionId: string,
    soulId: string,
  ): Promise<DiscussionSession | null> {
    const session = await this.requireSession(sessionId);
    if (session.participants.length <= 1) {
      throw new Error("At least 1 participant required");
    }
    await discussionStore.updateSession(sessionId, {
      participants: session.participants.filter((p) => p !== soulId),
    });
    return discussionStore.getSession(sessionId);
  }

  /** 会话删除后的资源回收：房间运行时 + engine 实例（factory Map 只增
   *  不减，不清理则每场讨论泄漏一个 AgentEngine；调用前须确认无活跃轮） */
  cleanupRoom(sessionId: string): void {
    this.rooms.delete(sessionId);
    agentEngineFactory.destroy(sessionId);
  }

  /** 开关更新（自动推进 / 本场自动批准） */
  async setTurnOptions(
    sessionId: string,
    patch: { autoAdvance?: boolean; autoApproveSession?: boolean },
  ): Promise<void> {
    const session = await this.requireSession(sessionId);
    await discussionStore.updateSession(sessionId, {
      turnState: { ...session.turnState, ...patch },
    });
  }

  // ── 审批路由（决策 4：完整工具） ────────────────────────

  private handleApprovalRequest(
    sessionId: string,
    toolId: string,
    argsSummary: string,
    approvalId: string,
  ): void {
    // 兜底：本场自动批准（allow_session 语义，UI 的 Switch 控制）
    discussionStore
      .getSession(sessionId)
      .then((session) => {
        if (session?.turnState.autoApproveSession) {
          const room = this.rooms.get(sessionId);
          room?.currentEngine?.resolveApproval(approvalId, "allow_session");
          return;
        }
        agentEvents.emit(DISCUSSION_EVENTS.APPROVAL_REQUEST, {
          sessionId,
          toolId,
          argsSummary,
          approvalId,
        });
      })
      .catch((e) => logError(`[Discussion] approval routing failed: ${e}`));
  }

  async resolveApproval(
    sessionId: string,
    approvalId: string,
    decision: "block" | "allow_once" | "allow_session",
  ): Promise<boolean> {
    const room = this.rooms.get(sessionId);
    if (!room?.currentEngine) return false;
    room.currentEngine.resolveApproval(approvalId, decision);
    return true;
  }

  /** 后台通知（Zotero 主窗口 ProgressWindow 轻提示，4s 自动关） */
  private notifyBackground(title: string, body: string): void {
    try {
      const pwId = progressWindowManager.create({ title });
      progressWindowManager.addLines(pwId, [
        { type: "default", text: body },
      ]);
      setTimeout(() => progressWindowManager.close(pwId), 4000);
    } catch (e) {
      Zotero.debug(`[Discussion] background notify failed: ${e}`);
    }
  }

  // ── 内部工具 ────────────────────────────────────────────

  private async requireSession(sessionId: string): Promise<DiscussionSession> {
    const session = await discussionStore.getSession(sessionId);
    if (!session) throw new Error(`Discussion session not found: ${sessionId}`);
    return session;
  }

  private soulName(id: string): string {
    return SoulManager.getSoul(id)?.name ?? id;
  }

  private async buildHistory(sessionId: string, selfSoulId: string): Promise<AIMessage[]> {
    const session = await discussionStore.getSession(sessionId);
    const messages = await discussionStore.getMessages(sessionId, HISTORY_LIMIT);
    // 纪要式压缩生效时：[快照] + 覆盖线之后原文（压测场景 6 方案）
    const digest =
      session?.turnState.digest && session.turnState.digestCoveredTurnIndex !== undefined
        ? {
            text: session.turnState.digest,
            coveredTurnIndex: session.turnState.digestCoveredTurnIndex,
          }
        : undefined;
    return buildTranscriptHistory(
      messages,
      selfSoulId,
      (id) => this.soulName(id),
      getString("discussion-user-label"),
      digest,
    );
  }

  private buildCustomInstructions(session: DiscussionSession, phase: DiscussionPhase): string {
    const names = session.participants
      .map((p) => this.soulName(p))
      .join(getString("discussion-name-separator"));
    return [
      getString("discussion-framing", { args: { names } }),
      getString(PHASE_INSTRUCTION_KEY[phase]),
      getString("discussion-length-hint"),
    ].join("\n\n");
  }

  private buildTimeline(result: any): any[] | undefined {
    // 对齐 sendMessage.saveAssistantResult 的 timeline 形状（actions+thinking 简化）
    const steps: any[] = [];
    if (result.thinkingSteps?.length) {
      result.thinkingSteps.forEach((t: string, i: number) => {
        if (t) steps.push({ type: "thinking", text: t, index: i });
      });
    }
    if (result.actions?.length) {
      for (const a of result.actions) {
        steps.push({
          type: "tool",
          name: a.toolName,
          success: a.success,
          result: typeof a.result === "string" ? a.result.slice(0, 1500) : undefined,
        });
      }
    }
    return steps.length ? steps : undefined;
  }

  private async saveSystemMessage(
    session: DiscussionSession,
    content: string,
  ): Promise<DiscussionMessage> {
    const room = this.getRoom(session.id, session.turnState.turnIndexSeq);
    const turnIndex = ++room.turnIndexSeq;
    const msg = await discussionStore.addMessage({
      sessionId: session.id,
      soulId: session.facilitatorSoulId,
      role: "system",
      content,
      turnIndex,
    });
    agentEvents.emit(DISCUSSION_EVENTS.MESSAGE_SAVED, {
      sessionId: session.id,
      message: msg,
    });
    return msg;
  }

  /**
   * 主持人 LLM 产出落库。kind 标记渲染形态（前端消费）：intervention =
   * 旁白（轻形态居中斜体，区别于发言）；summary = 纪要（prose 正文）。
   * 旧消息无 metadata.kind 时前端按 prose 兜底。
   */
  private async saveFacilitatorMessage(
    session: DiscussionSession,
    content: string,
    kind: "intervention" | "summary" = "intervention",
  ): Promise<DiscussionMessage> {
    const room = this.getRoom(session.id, session.turnState.turnIndexSeq);
    const turnIndex = ++room.turnIndexSeq;
    const msg = await discussionStore.addMessage({
      sessionId: session.id,
      soulId: session.facilitatorSoulId,
      role: "assistant",
      content,
      turnIndex,
      metadata: { kind },
    });
    agentEvents.emit(DISCUSSION_EVENTS.MESSAGE_SAVED, {
      sessionId: session.id,
      message: msg,
    });
    return msg;
  }

  private async saveErrorMessage(
    session: DiscussionSession,
    content: string,
  ): Promise<DiscussionMessage> {
    const room = this.getRoom(session.id, session.turnState.turnIndexSeq);
    const turnIndex = ++room.turnIndexSeq;
    const msg = await discussionStore.addMessage({
      sessionId: session.id,
      soulId: session.facilitatorSoulId,
      role: "error",
      content,
      turnIndex,
    });
    agentEvents.emit(DISCUSSION_EVENTS.MESSAGE_SAVED, {
      sessionId: session.id,
      message: msg,
    });
    return msg;
  }
}

const discussionOrchestrator = new DiscussionOrchestrator();
export default discussionOrchestrator;
export { discussionOrchestrator, DiscussionOrchestrator };
