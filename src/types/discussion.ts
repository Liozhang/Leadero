/**
 * Discussion Room types — 多 AI 角色围绕一篇 paper 的结构化讨论。
 *
 * 数据模型决策（2026-08-21 拍板）：独立表 leadero_discussion_sessions /
 * leadero_discussion_messages，与 chat 会话完全隔离（不进普通会话列表与
 * 全局搜索）。消息带单调 turn_index（编排器分配），解同毫秒 timestamp
 * 排序 tiebreak（chat MessageRepo 的已知隐患，见压测报告场景 10）。
 */

/** 讨论三阶段（决策 7）：发散 → 碰撞 → 收敛纪要 */
export type DiscussionPhase = "discussion" | "ideation" | "summary";

/**
 * 讨论会话状态机：
 * idle — 已创建未开始（等待参与者就位/用户点开始）
 * running — 某参与者发言执行中（engine.execute 进行时）
 * paused — 暂停点：一段发言完成，等待用户（继续/指定人/插话/主持人）
 * ended — 已结束（纪要已产出或用户放弃）
 * interrupted — Zotero 重启时发现 running/paused 的讨论被标记，待用户裁决
 */
export type DiscussionStatus =
  | "idle"
  | "running"
  | "paused"
  | "ended"
  | "interrupted";

/**
 * write-ahead 轮次状态：每轮 execute 前落库（压测阻断项 1），重启后据此
 * 恢复"继续（从暂停点）/ 放弃"。字段全部可 JSON 序列化。
 */
export interface DiscussionTurnState {
  /** 当前阶段 */
  phase: DiscussionPhase;
  /** 已完成的发言轮数（一次 participant 发言 = 1 轮） */
  roundIndex: number;
  /**
   * 算法预选的下一发言者（恢复时优先使用；可能与 pausedOn 相同）。
   * 清除时必须写 null 而非 undefined：turnState 经 JSON.stringify 落库，
   * undefined 键会被丢弃，而 updateSession 的 json_patch（RFC 7396）只
   * 合并出现的键——undefined 清不掉旧值，null 才删键（2026-08-23 审计
   * P0-3：残留会让逐步模式「继续」永远选中同一人）。
   */
  nextSpeaker?: string | null;
  /** 暂停时刚完成发言的 soulId（无则表示尚未开始过发言） */
  pausedOn?: string;
  /** turn_index 单调序号源：每条消息 +1，重启后从 DB 最大值重建 */
  turnIndexSeq: number;
  /** 自动推进开关（false = 每轮暂停等用户，决策 5 默认） */
  autoAdvance: boolean;
  /** 本场工具自动批准（决策 4 的 allow_session 兜底） */
  autoApproveSession: boolean;
  /** 本阶段内连续失败的 soulId（达阈值禁言至下阶段，压测场景 7） */
  failedSouls: string[];
  /** 纪要式压缩快照版本号（批次 2 启用；0 = 无快照） */
  digestVersion: number;
  /** 快照内容（批次 2：每 K 轮重写，所有 soul 共享，不进缓存前缀） */
  digest?: string;
  /** 快照覆盖到的最大 turnIndex（构建历史时只取其后的原文） */
  digestCoveredTurnIndex?: number;
  /** 快照生成时的轮次（下次压缩的起点） */
  lastDigestRound?: number;
  /** 上次主持人 LLM 介入时的轮次（停滞检测：距此 ≥ participants×2 提示可介入） */
  lastInterventionRound?: number;
  /** 路由器连续 silent 裁决数（用户插话清零；≥2 时 UI 提示"没人接话"） */
  consecutiveSilent?: number;
  /** 上次主持人旁白（路由器引导语）时的轮次——频率抑制：距此 <3 轮
   *  丢弃路由器旁白，防话痨主持（2026-08-23 用户裁决）；用户点介入
   *  不受限，但同样重置此计数 */
  lastFacilitatorRound?: number;
  /** 自动流动连续轮数（防失控上限；用户插话/手动继续清零） */
  autoTurnsStreak?: number;
}

export interface DiscussionSession {
  id: string;
  title: string;
  /** 锚定的 paper（批次 1：单篇锚定） */
  topicItemId?: number;
  /** 无 item 时的自由主题描述（UI 输入，可选） */
  topicText?: string;
  /** 参与者 soulId 列表（动态增删，只经编排器单写者落库） */
  participants: string[];
  /** 主持人（系统隐藏 soul，非席位） */
  facilitatorSoulId: string;
  phase: DiscussionPhase;
  status: DiscussionStatus;
  turnState: DiscussionTurnState;
  /** Summary 阶段产出的纪要 markdown */
  summary?: string;
  createdAt: number;
  updatedAt: number;
}

export interface DiscussionMessage {
  id: string;
  sessionId: string;
  /** 发言者 soulId（参与者 / facilitator）；用户插话固定 "user" */
  soulId: string;
  role: "user" | "assistant" | "system" | "error";
  content: string;
  /** 编排器分配的单调序号（全 session 唯一，排序唯一依据） */
  turnIndex: number;
  /** 工具调用 timeline / token 用量等（对齐 ChatMessageMetadata 用到的子集） */
  metadata?: Record<string, any>;
  timestamp: number;
}

/** DiscussionStore 层的 DB 行形状（JSON 列已解析） */
export interface DiscussionSessionRow {
  id: string;
  title: string;
  topic_item_id: number | null;
  topic_text: string | null;
  participants: string;
  facilitator_soul_id: string;
  phase: string;
  status: string;
  turn_state: string;
  summary: string | null;
  created_at: number;
  updated_at: number;
}

export interface DiscussionMessageRow {
  id: string;
  session_id: string;
  soul_id: string;
  role: string;
  content: string;
  metadata: string | null;
  turn_index: number;
  timestamp: number;
}

/** 讨论事件（AgentEventBus 扇出；Hub bridge 订阅转发到 iframe） */
export const DISCUSSION_EVENTS = {
  /** 某参与者开始发言（UI：头像 loading 态；身份走此事件，不依赖 content_delta） */
  SPEAKER_START: "discussion:speaker_start",
  /** 发言结束（含 error/cancelled 标记；UI 落库后整段替换） */
  SPEAKER_END: "discussion:speaker_end",
  /** 阶段切换 */
  PHASE_CHANGE: "discussion:phase_change",
  /** 会话状态变化（running/paused/ended/interrupted） */
  STATUS_CHANGE: "discussion:status_change",
  /** 新消息落库（含插话/system/纪要；UI 增量追加） */
  MESSAGE_SAVED: "discussion:message_saved",
  /** 发言 turn 失败（编排器已跳过，不废轮） */
  TURN_ERROR: "discussion:turn_error",
  /** 工具审批请求（路由到 DiscussionPanel 审批卡） */
  APPROVAL_REQUEST: "discussion:approval_request",
  /** 回合内引擎迭代进度（融合 Stage 2 T2.4：status/tools，供看板舞台消费；
   *  进度管道本走 sendMessage ctx 回调而非总线，讨论回合由此处补发） */
  TURN_PROGRESS: "discussion:turn_progress",
} as const;

export interface DiscussionSpeakerStartPayload {
  sessionId: string;
  soulId: string;
  turnIndex: number;
  phase: DiscussionPhase;
  roundIndex: number;
}

export interface DiscussionSpeakerEndPayload {
  sessionId: string;
  soulId: string;
  turnIndex: number;
  /** error → 该轮失败被跳过；cancelled → 用户取消该发言 */
  outcome: "completed" | "error" | "cancelled";
  errorMessage?: string;
}
