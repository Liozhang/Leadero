/**
 * discussionPure — 讨论室可单测的纯函数（零 Zotero 依赖，vitest 直接覆盖）。
 *
 * selectNextSpeakerPure：算法选人（加权轮转）
 * buildTranscriptHistory：转写 → 当前发言者视角的 conversationHistory
 */

import type { AIMessage } from "../../types/ai";
import type { DiscussionMessage } from "../../types/discussion";

/**
 * 算法选人（决策 6 混合方案的默认路径）：
 * - 权重 = 1/(1+已发言次数) —— 发言少者优先
 * - ×(1 + rand×0.15) 抖动 —— 防确定性死板
 * - 参与者 >1 时避免同一人连续发言（pausedOn 刚说过的不接棒）
 * - mutedSouls（禁言名单）跳过；全员禁言时解除禁言防死锁
 */
export function selectNextSpeakerPure(
  participants: string[],
  messageCounts: Record<string, number>,
  opts: { avoidSoulId?: string; mutedSouls?: string[] },
): string | null {
  const muted = new Set(opts.mutedSouls ?? []);
  let eligible = participants.filter((p) => !muted.has(p));
  if (eligible.length === 0) {
    eligible = [...participants];
  }
  if (eligible.length === 0) return null;
  if (opts.avoidSoulId && eligible.length > 1) {
    const withoutPrev = eligible.filter((p) => p !== opts.avoidSoulId);
    if (withoutPrev.length > 0) eligible = withoutPrev;
  }
  let best: string | null = null;
  let bestScore = -1;
  for (const p of eligible) {
    const count = messageCounts[p] ?? 0;
    const score = (1 / (1 + count)) * (1 + Math.random() * 0.15);
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

/**
 * 停滞提示阈值：距上次主持人介入 ≥ max(3, participants×2) 轮（决策 6）。
 * 纯函数单源：后端编排器与 UI 面板共同消费，防止双份漂移。
 */
export function stagnationThreshold(participantCount: number): number {
  return Math.max(3, participantCount * 2);
}

/** 工具历史注入的截断策略（对齐 sendMessage.rebuildHistoryWithToolContext） */
const MAX_TOOLS_PER_MESSAGE = 8;
const MAX_TOOL_RESULT_CHARS = 1500;

/**
 * 消息 metadata.timeline → `<tool-call-history>` 文本块（跨轮工具记忆，
 * 计划 §5 承诺项：参与者调用工具的结果需对后续轮次可见）。
 * 每 message 最多 8 个工具、每结果截 1500 字符——与 chat 侧同配方。
 * 无工具条目返回 null。
 */
export function formatToolHistoryBlock(
  metadata?: Record<string, any>,
): string | null {
  const timeline = metadata?.timeline;
  if (!Array.isArray(timeline)) return null;
  const tools = timeline.filter((s: any) => s?.type === "tool").slice(0, MAX_TOOLS_PER_MESSAGE);
  if (tools.length === 0) return null;
  const lines = tools.map((t: any) => {
    const name = typeof t.name === "string" ? t.name : "tool";
    const result =
      typeof t.result === "string" ? t.result.slice(0, MAX_TOOL_RESULT_CHARS) : "";
    return `- ${name}${t.success === false ? " (failed)" : ""}: ${result}`;
  });
  return `<tool-call-history>\n${lines.join("\n")}\n</tool-call-history>`;
}

/**
 * 转写 → 当前发言者视角的 conversationHistory（缓存友好的 MAD 转写形态）：
 * - 自己的历史发言 = assistant（"我说过"）
 * - 其他参与者 = user + `[名字]:` 前缀（发言者归属写进消息内容）
 * - 用户插话 = user + `[userLabel]:` 前缀
 * - system/error（主持人播报/跳过提示）= user + 方括号包裹（不冒充发言）
 * - assistant 消息带工具 timeline 时追加 `<tool-call-history>` 块（跨轮工具
 *   记忆——决策 4 完整工具下，参与者调过的工具对后续轮次可见）
 *
 * digest 支持纪要式压缩：存在快照时 history = [快照 user 消息] + 覆盖线之后的
 * 原文（同 batch2 压测场景 6 方案——快照只在整个轮次边界整体替换）。
 */
export function buildTranscriptHistory(
  messages: DiscussionMessage[],
  selfSoulId: string,
  soulName: (id: string) => string,
  userLabel: string,
  digest?: { text: string; coveredTurnIndex: number },
): AIMessage[] {
  const out: AIMessage[] = [];
  if (digest) {
    out.push({ role: "user", content: digest.text });
  }
  for (const m of digest ? messages.filter((x) => x.turnIndex > digest.coveredTurnIndex) : messages) {
    const toolBlock = formatToolHistoryBlock(m.metadata);
    if (m.soulId === selfSoulId && m.role === "assistant") {
      out.push({
        role: "assistant",
        content: toolBlock ? `${m.content}\n\n${toolBlock}` : m.content,
      });
    } else if (m.role === "user") {
      out.push({ role: "user", content: `${userLabel}: ${m.content}` });
    } else if (m.role === "system" || m.role === "error") {
      out.push({ role: "user", content: `[${m.content}]` });
    } else {
      const base = `${soulName(m.soulId)}: ${m.content}`;
      out.push({ role: "user", content: toolBlock ? `${base}\n\n${toolBlock}` : base });
    }
  }
  return out;
}

export interface FacilitatorDecision {
  /** 建议的下一发言者 soulId（可选——解析失败或未给时回落算法选人） */
  nextSpeaker?: string;
  /** 主持人引导语（给全场的转场/点拨） */
  intervention?: string;
  /** 建议切换的阶段（可选） */
  suggestedPhaseTransition?: "discussion" | "ideation" | "summary";
}

/**
 * 解析主持人 LLM 的结构化决策输出。容错策略（对齐 CrossSoulValidator 的
 * 分层解析）：优先提取首个 JSON 对象；无 JSON 时把全文当 intervention 文本
 * （主持人自由文本仍有引导价值），返回 { intervention: 全文 }。
 * 永不 throw——失败面收敛为 { intervention: 原文 }。
 */
export function parseFacilitatorDecision(raw: string): FacilitatorDecision {
  const text = (raw ?? "").trim();
  if (!text) return {};
  // 提取第一个 {...} 块（容许 markdown 代码围栏包裹）
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidates = fence ? [fence[1], text] : [text];
  for (const candidate of candidates) {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start === -1 || end <= start) continue;
    try {
      const obj = JSON.parse(candidate.slice(start, end + 1));
      if (obj && typeof obj === "object") {
        const out: FacilitatorDecision = {};
        if (typeof obj.nextSpeaker === "string" && obj.nextSpeaker)
          out.nextSpeaker = obj.nextSpeaker;
        if (typeof obj.intervention === "string" && obj.intervention)
          out.intervention = obj.intervention;
        if (
          obj.suggestedPhaseTransition === "discussion" ||
          obj.suggestedPhaseTransition === "ideation" ||
          obj.suggestedPhaseTransition === "summary"
        )
          out.suggestedPhaseTransition = obj.suggestedPhaseTransition;
        return out;
      }
    } catch {
      // 尝试下一个候选
    }
  }
  return { intervention: text };
}

export interface RouterDecision {
  /** reply = speaker 发言；join = joinSoul/joinCreate 加入并发言；silent = 无人响应（等用户） */
  action: "reply" | "silent" | "join";
  speaker?: string;
  joinSoul?: string;
  /** 现场造人：话题转向但池中无人对口时，路由器给出人设草稿直接造一位 */
  joinCreate?: GuestSoulDraft;
  /** 路由器附带的引导语（可选，落库为 facilitator 发言） */
  intervention?: string;
}

/**
 * 解析路由器 LLM 裁决（群聊式自主应答模型）。容错同 parseFacilitatorDecision：
 * 围栏/裸 JSON 提取，解析失败或字段非法时安全降级为 silent（宁可冷场也不
 * 让无效 speaker 进编排器）。
 *
 * 兼容旧主持人协议形状（2026-08-24 冷场根因）：facilitator 人设曾长期教模型
 * 用 {"nextSpeaker": id} 回应「决定下一位发言者」类任务——路由调用挂着同一
 * 人设，模型会惯性输出该字段名。nextSpeaker 视为 speaker 别名；模型没写
 * action 但给了 speaker 时视为 reply 意图（显式 silent 仍优先）。
 */
export function parseRouterDecision(raw: string): RouterDecision {
  const text = (raw ?? "").trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidates = fence ? [fence[1], text] : [text];
  for (const candidate of candidates) {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start === -1 || end <= start) continue;
    try {
      const obj = JSON.parse(candidate.slice(start, end + 1));
      if (obj && typeof obj === "object") {
        const out: RouterDecision = { action: "silent" };
        if (obj.action === "reply" || obj.action === "silent" || obj.action === "join") {
          out.action = obj.action;
        }
        const speakerField =
          typeof obj.speaker === "string" && obj.speaker
            ? obj.speaker
            : typeof obj.nextSpeaker === "string" && obj.nextSpeaker
              ? obj.nextSpeaker
              : undefined;
        if (speakerField) {
          out.speaker = speakerField;
          if (!obj.action) out.action = "reply";
        }
        if (typeof obj.joinSoul === "string" && obj.joinSoul) out.joinSoul = obj.joinSoul;
        if (
          obj.joinCreate &&
          typeof obj.joinCreate === "object" &&
          typeof obj.joinCreate.name === "string" &&
          obj.joinCreate.name.trim() &&
          typeof obj.joinCreate.personality === "string" &&
          obj.joinCreate.personality.trim()
        ) {
          out.joinCreate = {
            name: obj.joinCreate.name.trim().slice(0, 24),
            personality: obj.joinCreate.personality.trim().slice(0, 200),
          };
        }
        if (typeof obj.intervention === "string" && obj.intervention)
          out.intervention = obj.intervention;
        return out;
      }
    } catch {
      // 尝试下一个候选
    }
  }
  return { action: "silent" };
}

/**
 * 路由裁决的 speaker/joinSoul 字符串 → 合法 id：精确 id > 忽略大小写 id >
 * 显示名匹配。roster 是「id | 名字」对照表，LLM 回显展示名而非 id 是高频
 * 形态——不归一会让有效裁决全部落空成冷场（与协议别名同类的失配防护）。
 */
export function resolveRouterSpeaker(
  candidate: string | undefined,
  participants: string[],
  soulName: (id: string) => string,
): string | undefined {
  const c = (candidate ?? "").trim();
  if (!c) return undefined;
  if (participants.includes(c)) return c;
  const lower = c.toLowerCase();
  const byLower = participants.find((p) => p.toLowerCase() === lower);
  if (byLower) return byLower;
  return participants.find((p) => soulName(p).trim() === c);
}

export interface GuestSoulDraft {
  name: string;
  personality: string;
}

/** 现场造人产物解析：{"participants":[ids], "create":[{name,personality}]} */
export interface ConvokeResult {
  pick: string[];
  create: GuestSoulDraft[];
}

/**
 * 解析初始召集输出（含现场造人扩展）。pick 池内校验由调用方过滤；
 * create 只收结构合法条目（name/personality 均非空字符串）并做长度钳制。
 * 失败返回 null（调用方走默认搭档兜底）。
 */
export function parseConvokeResult(raw: string): ConvokeResult | null {
  const text = (raw ?? "").trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidates = fence ? [fence[1], text] : [text];
  for (const candidate of candidates) {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start === -1 || end <= start) continue;
    try {
      const obj = JSON.parse(candidate.slice(start, end + 1));
      if (!obj || typeof obj !== "object") continue;
      const pick =
        Array.isArray(obj.participants) &&
        obj.participants.every((x: unknown) => typeof x === "string")
          ? (obj.participants as string[])
          : [];
      const create: GuestSoulDraft[] = [];
      if (Array.isArray(obj.create)) {
        for (const c of obj.create) {
          if (
            c &&
            typeof c === "object" &&
            typeof c.name === "string" &&
            c.name.trim() &&
            typeof c.personality === "string" &&
            c.personality.trim()
          ) {
            create.push({
              name: c.name.trim().slice(0, 24),
              personality: c.personality.trim().slice(0, 200),
            });
          }
        }
      }
      if (pick.length > 0 || create.length > 0) return { pick, create };
      return null;
    } catch {
      // 尝试下一个候选
    }
  }
  return null;
}

/** token 总量格式化（1234 → 1.2k） */
export function formatTokenTotal(total: number): string {
  if (total >= 1000) return `${(total / 1000).toFixed(1)}k`;
  return String(total);
}

/**
 * 解析初始召集输出 {"participants": [...]}。无效/越界条目由调用方过滤；
 * 这里只负责结构提取，失败返回 null（调用方走默认搭档兜底）。
 */
export function parseConvokeList(raw: string): string[] | null {
  const text = (raw ?? "").trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidates = fence ? [fence[1], text] : [text];
  for (const candidate of candidates) {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start === -1 || end <= start) continue;
    try {
      const obj = JSON.parse(candidate.slice(start, end + 1));
      if (
        obj &&
        typeof obj === "object" &&
        Array.isArray(obj.participants) &&
        obj.participants.every((x: unknown) => typeof x === "string")
      ) {
        return obj.participants as string[];
      }
    } catch {
      // 尝试下一个候选
    }
  }
  return null;
}
