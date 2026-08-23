/**
 * sendMessage handler — attachment parsing, agent execution, buildTimeline.
 *
 * Shared between SidebarBridge and ChatWindowBridge.
 */

import chatHistoryStore from "../../core/memory/ChatHistoryStore";
import PermissionManager from "../../core/security/PermissionManager";
import agentRouter from "../../core/routing/AgentRouter";
import agentEngineFactory from "../../core/agent/AgentEngineFactory";
import agentExecutionGate from "../../core/agent/agentExecutionGate";
import { getString } from "../../utils/locale";
import { friendlyErrorKey } from "../../utils/errorMessages";
import { truncate } from "../../utils/truncate";
import type { ChatMessage, ProgressStep } from "../../types/chat";
import type { AIMessage } from "../../types/ai";
import type { BridgeContext } from "./BridgeContext";
import { buildTimeline } from "../../core/agent/buildTimeline";

/** Resolve agent config for a given agent ID. Used for auto-routing. */
function resolveAgentConfig(
  ctx: BridgeContext,
  agentId: string,
):
  | {
      routedAllowedTools: string[] | undefined;
      routedAutoApprove: string[] | undefined;
      routedAlwaysConfirm: string[] | undefined;
      routedSoulId: string | undefined;
      routedTemperature: number | undefined;
    }
  | undefined {
  try {
    const agent = agentRouter.getAgent(agentId);
    if (!agent) return undefined;
    return {
      routedAllowedTools: agent.tools?.length ? agent.tools : undefined,
      routedAutoApprove: agent.permissions?.autoApprove,
      routedAlwaysConfirm: agent.permissions?.alwaysConfirm,
      routedSoulId:
        agent.soulId && agent.soulId !== ctx.getState().soulId
          ? agent.soulId
          : undefined,
      routedTemperature: agent.temperature,
    };
  } catch {
    // Zotero integration: return undefined on failure
    return undefined;
  }
}

/** Request tool approval from the user via frontend UI */
export function requestApproval(
  ctx: BridgeContext,
  toolId: string,
  argsSummary: string,
  approvalId: string,
  sid: string,
): void {
  ctx.notify("progress", {
    type: "approval_request",
    sessionId: sid,
    approvalId,
    skillId: toolId,
    argsSummary,
  });
}

/** Request continuation prompt from user when iteration limit reached */
export function requestContinuation(
  ctx: BridgeContext,
  iterations: number,
  continuationId: string,
  sid: string,
): void {
  ctx.notify("progress", {
    type: "continuation_request",
    sessionId: sid,
    continuationId,
    iterations,
  });
}

/** Non-blocking: returns queued steering text or null. Never blocks. */
export function requestSteering(ctx: BridgeContext): string | null {
  const state = ctx.getState();
  if (state.steeringQueue.length > 0) {
    const text = state.steeringQueue[0];
    ctx.setState({ steeringQueue: state.steeringQueue.slice(1) });
    return text;
  }
  return null;
}

/** Execute agent and wire up progress/stream/approval callbacks */
export async function executeAgent(
  ctx: BridgeContext,
  sid: string,
  message: string,
  history: { role: string; content: string }[],
  sessionContext?: any,
  images?: Array<{ type: "image_url"; dataUrl: string }>,
  customInstructions?: string,
  routedAllowedTools?: string[],
  routedAutoApprove?: string[],
  routedAlwaysConfirm?: string[],
  routedSoulId?: string,
  routedTemperature?: number,
  feature?: string,
): Promise<any> {
  const api = ctx.getApi();
  if (!api) return null;

  const agentContext: any = { sessionId: sid };
  if (sessionContext?.itemId) agentContext.itemId = sessionContext.itemId;
  if (sessionContext?.collectionId)
    agentContext.collectionId = sessionContext.collectionId;

  // Route to per-session engine via Factory (Task 1.4).
  // context.sessionId is required so AgentEngine.executeInternal can register
  // this engine as leader for the session (Task 1.3).
  const engine = agentEngineFactory.create(sid);
  // Callers filter history to 'user'|'assistant' roles, which is a valid
  // subset of AIMessage.role; cast to satisfy AgentInput typing.
  const conversationHistory = history as AIMessage[];
  // 全局执行互斥（2026-08-23 讨论室审计 P1-8 用户裁决「加锁」）：chat 与
  // discussion/research 的 engine.execute 共用 agentExecutionGate 串行链，
  // 防止跨特性并发踩 provider registry/权限栈全局态。只锁 execute 本身，
  // steering/审批回调不受阻塞
  return agentExecutionGate.run(() =>
    engine.execute({
      message,
      soulId: routedSoulId || ctx.getState().soulId,
      mode: "agent",
      conversationHistory,
      customInstructions: customInstructions || "",
      context: {
        ...agentContext,
        sessionId: sid,
        traceId: agentContext.traceId ?? sid,
      },
      feature: feature || "chat",
      ...(images?.length ? { images } : {}),
      ...(routedAllowedTools?.length ? { allowedTools: routedAllowedTools } : {}),
      ...(routedAutoApprove?.length
        ? { agentAutoApprove: routedAutoApprove }
        : {}),
      ...(routedAlwaysConfirm?.length
        ? { agentAlwaysConfirm: routedAlwaysConfirm }
        : {}),
      ...(routedTemperature !== undefined
        ? { agentTemperature: routedTemperature }
        : {}),
      onToolApproval: (
        toolId: string,
        argsSummary: string,
        approvalId: string,
      ) => {
        requestApproval(ctx, toolId, argsSummary, approvalId, sid);
      },
      onContinuation: (iterations: number, continuationId: string) => {
        requestContinuation(ctx, iterations, continuationId, sid);
      },
      onSteering: () => requestSteering(ctx),
      onIteration: (iteration: number, info: any) => {
        ctx.notify("progress", {
          type: "iteration",
          sessionId: sid,
          iteration,
          info,
        });
      },
      onStream: (event: any) => {
        ctx.notify("stream", event);
      },
    }),
  );
}

/** Format byte count as human-readable size (B/KB/MB). Not exported. */
function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

/**
 * Append metadata-mismatch warnings to chat content when MetadataVerifier
 * flagged fabricated titles/years near citations. Mirrors how
 * verifyContent appends `chat-verification-failed` on error — surfacing the
 * result inline so chat users see fabrication warnings (previously the field
 * was populated by AgentEngine but silently discarded here).
 *
 * Returns the original content unchanged when there are no mismatches.
 * Caps the listed entries at 5 to avoid flooding a chat reply; the rest are
 * summarized by count in the banner.
 */
function appendMetadataWarnings(
  content: string,
  mismatches:
    | Array<{
        itemId: number;
        field: "title" | "year";
        aiSaid: string;
        zoteroSays: string;
        similarity?: number;
      }>
    | undefined,
): string {
  if (!mismatches || mismatches.length === 0) return content;
  const shown = mismatches.slice(0, 5);
  const lines = [
    "",
    "---",
    getString("chat-metadata-mismatch-banner", {
      args: { count: mismatches.length },
    }),
    "",
    ...shown.map((m) => {
      if (m.field === "title") {
        const simSuffix =
          m.similarity != null
            ? ` (similarity ${m.similarity.toFixed(2)})`
            : "";
        return `- itemId:${m.itemId} — AI wrote "${m.aiSaid}" but Zotero has "${m.zoteroSays}"${simSuffix}`;
      }
      return `- itemId:${m.itemId} — AI wrote ${m.aiSaid} but Zotero has ${m.zoteroSays}`;
    }),
  ];
  if (mismatches.length > shown.length) {
    lines.push(`- …and ${mismatches.length - shown.length} more`);
  }
  return `${content}\n${lines.join("\n")}`;
}

/** Append a compact verification-status line so the user can distinguish
 *  "verified" from "not checked". Mirrors appendMetadataWarnings but for the
 *  verificationReport (which layers ran, counts, degradations).
 *
 *  Only appends when something is worth surfacing: verification didn't run,
 *  a layer flagged issues, or a degradation occurred. A clean full-pass with
 *  no flags produces no line (to avoid noise on every message).
 */
function appendVerificationReport(
  content: string,
  report:
    | {
        ran: boolean;
        citation?: {
          ran: boolean;
          total: number;
          valid: number;
          flagged: number;
        };
        claim?: {
          ran: boolean;
          total: number;
          verified: number;
          flagged: number;
          embeddingUsed: boolean;
        };
        metadata?: { ran: boolean; mismatches: number };
        degraded?: string[];
      }
    | undefined,
): string {
  if (!report) return content;
  const lines: string[] = [""];

  // Check degraded flags FIRST — they can appear with ran:false (e.g.
  // context-overflow-fallback sets ran:false + degraded). Previously the
  // degraded check was buried inside the ran===true else-branch, so these
  // critical warnings were silently dropped.
  const degradedParts: string[] = [];
  if (report.degraded && report.degraded.length > 0) {
    if (report.degraded.includes("context-overflow-fallback")) {
      degradedParts.push(getString("chat-verification-context-overflow"));
    }
    if (report.degraded.includes("verification-threw")) {
      degradedParts.push(getString("chat-verification-threw"));
    }
    if (report.degraded.includes("claim-embedding-unavailable")) {
      degradedParts.push(getString("chat-verification-embedding-degraded"));
    }
  }

  if (!report.ran) {
    // Verification short-circuited (no tool calls / empty / threw).
    if (degradedParts.length > 0) {
      // Specific degradation reason available — show it instead of the
      // generic "not run" message so the user knows WHY it's unverified.
      for (const p of degradedParts) lines.push(`> ${p}`);
    } else {
      lines.push(getString("chat-verification-not-run"));
    }
  } else {
    const parts: string[] = [...degradedParts];
    if (report.citation && report.citation.flagged > 0) {
      parts.push(
        getString("chat-verification-citation-issues", {
          args: {
            flagged: report.citation.flagged,
            total: report.citation.total,
          },
        }),
      );
    }
    if (report.claim) {
      if (report.claim.total === 0) {
        // No [[itemId:N]] markers — claim verification had nothing to check.
      } else if (report.claim.flagged > 0) {
        parts.push(
          getString("chat-verification-claim-issues", {
            args: { flagged: report.claim.flagged, total: report.claim.total },
          }),
        );
      }
    }
    if (parts.length > 0) {
      lines.push(`> ⚠️ ${getString("chat-verification-status")}`);
      for (const p of parts) lines.push(`> - ${p}`);
    } else {
      return content; // clean pass, no noise
    }
  }

  return `${content}\n---\n${lines.join("\n")}`;
}

/** Validate send payload — reject empty content with no attachments. */
function validateSendPayload(
  content: string,
  attachments: any[] | undefined,
): boolean {
  if (!content?.trim() && !attachments?.length) return false;
  return true;
}

/** Handle busy-session case: save user message best-effort, then error out. */
async function handleBusySession(
  ctx: BridgeContext,
  engine: any,
  activeSid: string,
  state: any,
  api: any,
  content: string,
  attachments: any[] | undefined,
): Promise<boolean> {
  if (engine.getState().status !== "executing") return false;
  try {
    if (activeSid !== state.sessionId) {
      ctx.setState({ sessionId: activeSid });
      const session = await api.session
        .getSession(activeSid)
        .catch(() => {
          // session 持久化查询失败不应阻塞消息发送：消息仍可正常发送，
          // 只是 session 元数据（如标题）可能在切换后短暂不可用
          return null;
        });
      ctx.setState({ sessionPersisted: !!session });
      PermissionManager.clearSessionCache(activeSid);
    }
    await ctx.ensureSessionPersisted();
    await api.chat.addMessage(
      activeSid,
      ctx.getState().soulId,
      "user",
      content,
      {
        attachments: attachments?.length ? attachments : undefined,
      },
    );
    ctx.notify("progress", {
      type: "user_message_added",
      sessionId: activeSid,
    });
  } catch {
    // Zotero integration: best-effort save
  }
  ctx.notify("progress", {
    type: "error",
    sessionId: activeSid,
    error: getString("multi-agent-busy-in-session"),
  });
  return true;
}

/** Sync sessionId into ctx state when React switched sessions. */
async function syncSessionIfNeeded(
  ctx: BridgeContext,
  activeSid: string,
  state: any,
  api: any,
): Promise<void> {
  if (activeSid !== state.sessionId) {
    ctx.setState({ sessionId: activeSid });
    const session = await api.session
      .getSession(activeSid)
      .catch(() => {
        // session 持久化查询失败不应阻塞消息发送（同 handleSendMessage 逻辑）
        return null;
      });
    ctx.setState({ sessionPersisted: !!session });
    PermissionManager.clearSessionCache(activeSid);
  }
}

/**
 * Rebuild conversation history as AIMessage[], enriching assistant messages with
 * their persisted tool-call history (metadata.timeline).
 *
 * Tool call results are injected as a structured text block appended to the
 * assistant message content. This gives the agent cross-turn tool memory — it
 * can see what tools it called and what they returned in previous turns, not
 * just the final text answer.
 *
 * CACHE SAFETY: Each message's tool-history block is deterministic — it depends
 * solely on that message's own immutable metadata.timeline (written once by
 * saveAssistantResult, never mutated). The same DB message always produces the
 * same tool-history block across turns, so prefix caching is preserved.
 *
 * Per-result size is capped by a fixed constant (MAX_TOOL_RESULT_CHARS), NOT by
 * a dynamic cross-message budget. A dynamic budget would make older messages'
 * tool-history shrink as the conversation grows — changing their content and
 * invalidating the cached prefix. Token overflow is instead handled downstream
 * by ContextTruncator (tool-message compaction) and AgentEngine's 85% auto-compact.
 *
 * Uses text injection (not native tool/toolCall messages) to avoid API message-
 * sequence validation constraints and gracefully handle any timeline gaps.
 */
function rebuildHistoryWithToolContext(history: ChatMessage[]): AIMessage[] {
  const result: AIMessage[] = [];
  for (const m of history) {
    if (m.role !== "user" && m.role !== "assistant") continue;
    if (m.role !== "assistant" || !m.metadata?.timeline) {
      result.push({ role: m.role, content: m.content });
      continue;
    }
    const toolItems = m.metadata.timeline.filter(
      (
        t,
      ): t is {
        type: "tool";
        id: string;
        name: string;
        args: any;
        result?: any;
        success?: boolean;
      } => t.type === "tool",
    );
    if (toolItems.length === 0) {
      result.push({ role: m.role, content: m.content });
      continue;
    }
    // Deterministic per-message cap: keep only the most recent tool calls.
    // This is cache-friendly (always the last N for a given message) and bounds
    // the per-message tool-history size. Overflow at conversation level is
    // handled downstream by auto-compact.
    const cappedToolItems =
      toolItems.length > MAX_TOOLS_PER_MESSAGE
        ? toolItems.slice(-MAX_TOOLS_PER_MESSAGE)
        : toolItems;
    const toolBlock = formatToolHistoryBlock(cappedToolItems);
    result.push({
      role: m.role,
      content: m.content + "\n" + toolBlock,
    });
  }
  return result;
}

/**
 * Fixed per-result character cap for tool-history injection.
 *
 * This is a CONSTANT, not a dynamic budget — it ensures the same DB message
 * always produces the same tool-history block (cache-friendly). Token overflow
 * at the conversation level is handled downstream by auto-compact, not here.
 */
const MAX_TOOL_RESULT_CHARS = 1500;

/**
 * Max tool calls to inject per assistant message (deterministic: always the
 * most recent N). Bounds per-message tool-history size so a single turn with
 * many tool calls doesn't dominate context. Cache-friendly because it's a
 * constant — the same message always keeps the same last-N tools.
 */
const MAX_TOOLS_PER_MESSAGE = 8;

/**
 * Format a list of tool calls (from metadata.timeline) into a structured text
 * block that the LLM can understand as "tools I called and their results".
 */
function formatToolHistoryBlock(
  tools: Array<{
    id: string;
    name: string;
    args: any;
    result?: any;
    success?: boolean;
  }>,
): string {
  const lines: string[] = ["<tool-call-history>"];
  lines.push("Tools called during this turn (results preserved for context):");
  for (const t of tools) {
    const status = t.success === false ? " (failed)" : "";
    const argsStr = formatToolArgs(t.args);
    const resultStr = formatToolResult(t.result, t.success);
    lines.push(`[${t.name}]${status}`);
    if (argsStr) lines.push(`  args: ${argsStr}`);
    if (resultStr) lines.push(`  result: ${resultStr}`);
  }
  lines.push("</tool-call-history>");
  return lines.join("\n");
}

/** Compact string representation of tool arguments for context injection. */
function formatToolArgs(args: any): string {
  if (args == null) return "";
  if (typeof args === "string") {
    try {
      const parsed = JSON.parse(args);
      return truncate(JSON.stringify(parsed), 200);
    } catch {
      // Zotero integration: fallback to raw string truncation
      return truncate(args, 200);
    }
  }
  try {
    return truncate(JSON.stringify(args), 200);
  } catch {
    // Zotero integration: return empty on JSON.stringify failure
    return "";
  }
}

/** Compact string representation of a tool result for context injection. */
function formatToolResult(result: any, success?: boolean): string {
  if (result == null)
    return success === false ? "(no result — tool failed)" : "";
  let text: string;
  if (typeof result === "string") {
    text = result;
  } else {
    try {
      text = JSON.stringify(result);
    } catch {
      // Zotero integration: fallback to String()
      text = String(result);
    }
  }
  // Strip HTML tags for cleaner context (tool results often contain HTML notes)
  text = text.replace(/<[^>]+>/g, "").trim();
  return truncate(text, MAX_TOOL_RESULT_CHARS);
}

/** Persist the user message and emit progress events. */
async function persistUserMessage(
  ctx: BridgeContext,
  api: any,
  activeSid: string,
  soulId: string,
  content: string,
  attachments: any[] | undefined,
): Promise<void> {
  await api.chat.addMessage(activeSid, soulId, "user", content, {
    attachments: attachments?.length ? attachments : undefined,
  });
  ctx.notify("progress", { type: "user_message_added", sessionId: activeSid });
}

/** Load and resolve session context (mode-aware item/collection injection, lazy PDF structure). */
export async function loadSessionContext(
  ctx: BridgeContext,
  activeSid: string,
  api?: any,
): Promise<any> {
  let sessionContext: any = undefined;
  if (api) {
    try {
      const session = await api.session.getSession(activeSid);
      if (session?.context) sessionContext = session.context;
    } catch {
      // Zotero integration: session may not exist yet
    }
  }

  // Real-time context resolution: item context only in sidebar mode
  // Collection context is resolved in BOTH modes
  try {
    const { resolve: resolveContext } =
      await import("../../core/context/CurrentContextResolver");
    const liveCtx = resolveContext();

    if (ctx.isSidebarMode()) {
      // Item context only in sidebar mode (standalone window should not auto-fetch reader context)
      if (!sessionContext?.itemId && liveCtx.primaryItemId) {
        sessionContext = sessionContext || {};
        sessionContext.itemId = liveCtx.primaryItemId;
      }
      if (
        !sessionContext?.selectedItems?.length &&
        liveCtx.selectedItemIds.length > 0
      ) {
        sessionContext = sessionContext || {};
        sessionContext.selectedItems = liveCtx.selectedItemIds;
      }
    } else {
      // Standalone mode: clear persisted item context so it only comes from explicit chip attachments
      if (sessionContext) {
        delete sessionContext.itemId;
        delete sessionContext.selectedItems;
      }
    }

    // Collection context in BOTH modes
    if (!sessionContext?.collectionId && liveCtx.collection) {
      sessionContext = sessionContext || {};
      sessionContext.collectionId = liveCtx.collection.id;
    }
  } catch {
    // Zotero integration: Context resolution is best-effort
  }

  // --- Lazy PDF structure extraction (Reader sidebar only) ---
  if (sessionContext?.itemId) {
    try {
      const { default: sectionTreeCache } =
        await import("../../core/pdf/SectionTreeCache");
      await sectionTreeCache.getOrBuild(sessionContext.itemId);
    } catch {
      // Zotero integration: structure extraction is best-effort
    }
  }

  return sessionContext;
}

/** Parse attachments into enriched content + agent images, returning mutated sessionContext separately. */
async function parseAttachments(
  attachments: any[] | undefined,
  content: string,
  sessionContext: any,
): Promise<{
  enrichedContent: string;
  agentImages: Array<{ type: "image_url"; dataUrl: string }>;
  sessionContext: any;
}> {
  let enrichedContent = content;
  const agentImages: Array<{ type: "image_url"; dataUrl: string }> = [];

  if (!attachments?.length)
    return { enrichedContent, agentImages, sessionContext };

  // 1. Images → AgentInput.images
  const imageAtts = attachments.filter((a: any) => a.type === "image");
  if (imageAtts.length > 0) {
    agentImages.push(
      ...imageAtts.map((a: any) => ({
        type: "image_url" as const,
        dataUrl: a.content,
      })),
    );
  }

  // 2. Zotero items → extract metadata and append to content
  const itemAtts = attachments.filter((a: any) => a.type === "zotero-item");
  if (itemAtts.length > 0) {
    const itemParts: string[] = [];
    for (const att of itemAtts) {
      try {
        const item = await Zotero.Items.getAsync(parseInt(att.content));
        if (item) {
          const title = item.getField("title") || "";
          const authors = item.getField("firstCreator") || "";
          const year = item.getField("year") || item.getField("date") || "";
          const abstractNote = item.getField("abstractNote") || "";
          const doi = item.getField("DOI") || "";
          const itemType = item.itemType || "";
          const abstract = truncate(abstractNote, 800);
          itemParts.push(
            `---\nAttached Item: ${title}\n` +
              `Type: ${itemType}\n` +
              `Authors: ${authors}\n` +
              `Year: ${year}\n` +
              `DOI: ${doi || "N/A"}\n` +
              `Abstract: ${abstract || "N/A"}\n---`,
          );
        }
      } catch {
        // Zotero integration: item not found
      }
    }
    if (itemParts.length > 0) {
      enrichedContent += "\n\n" + itemParts.join("\n\n");
    }
  }

  // 3. Quotes → inject quoted text with metadata
  const quoteAtts = attachments.filter((a: any) => a.type === "quote");
  if (quoteAtts.length > 0) {
    for (const att of quoteAtts) {
      try {
        const q = JSON.parse(att.content);
        if (q.text) {
          const meta: string[] = [];
          if (q.title) meta.push(q.title);
          meta.push(`p.${q.page}`);
          if (q.chapter) meta.push(q.chapter);
          enrichedContent += `\n\n> ${q.text}\n> — ${meta.join(", ")}`;
        }
      } catch {
        // Zotero integration: malformed quote JSON
      }
    }
  }

  // 4. Zotero collection → inject collection context
  const collectionAtts = attachments.filter(
    (a: any) => a.type === "zotero-collection",
  );
  if (collectionAtts.length > 0) {
    const colAtt = collectionAtts[collectionAtts.length - 1];
    const count = colAtt.itemCount ?? "?";
    enrichedContent += `\n\n[Active Collection: ${colAtt.name} (ID: ${colAtt.content}, ${count} items)]`;
    if (!sessionContext) sessionContext = {};
    sessionContext.collectionId = parseInt(colAtt.content);
  }

  // 5. file-path attachments → reveal absolute paths
  const filePathAtts = attachments.filter((a: any) => a.type === "file-path");
  if (filePathAtts.length > 0) {
    const lines = filePathAtts.map((a: any) => {
      const size = a.size ? ` (${formatSize(a.size)})` : "";
      return `- ${a.content}${size}`;
    });
    enrichedContent +=
      "\n\n[Attached files for this turn — use read-file/parse-csv/parse-json tools to read them]\n" +
      lines.join("\n");
  }

  // 6. Legacy PDF/text files (drag-drop, no path) → filename hint
  const legacyFileAtts = attachments.filter(
    (a: any) =>
      (a.type === "pdf" ||
        a.type === "text" ||
        a.type === "other" ||
        a.type === "file") &&
      a.type !== "file-path",
  );
  if (legacyFileAtts.length > 0) {
    const fileNames = legacyFileAtts
      .map((a: any) => a.name || a.content)
      .filter(Boolean);
    if (fileNames.length > 0) {
      enrichedContent +=
        "\n\n[Attached files (no path available): " +
        fileNames.join(", ") +
        "]";
    }
  }

  return { enrichedContent, agentImages, sessionContext };
}

/** Resolve agent routing configuration for a given agentId / mode. */
function resolveRoutingConfig(
  ctx: BridgeContext,
  isReaderWithItem: boolean,
  agentId: string | undefined,
  content?: string,
): {
  allowedTools: string[] | undefined;
  autoApprove: string[] | undefined;
  alwaysConfirm: string[] | undefined;
  soulId: string | undefined;
  temperature: number | undefined;
} {
  const fallback = {
    allowedTools: undefined,
    autoApprove: undefined,
    alwaysConfirm: undefined,
    soulId: undefined,
    temperature: undefined,
  };

  // 1. Slash-command intent routing (gated by leading "/" so free-text like
  // "please compare these papers" is not mis-routed).
  if (content) {
    const cmd = content.trim().split(/\s+/)[0].toLowerCase();
    if (cmd === "/digest" || cmd === "/synthesize" || cmd === "/cluster") {
      const cfg = resolveAgentConfig(ctx, "digest-agent");
      if (cfg)
        return {
          allowedTools: cfg.routedAllowedTools,
          autoApprove: cfg.routedAutoApprove,
          alwaysConfirm: cfg.routedAlwaysConfirm,
          soulId: cfg.routedSoulId,
          temperature: cfg.routedTemperature,
        };
    } else if (cmd === "/rebuttal") {
      const cfg = resolveAgentConfig(ctx, "rebuttal-strategist");
      if (cfg)
        return {
          allowedTools: cfg.routedAllowedTools,
          autoApprove: cfg.routedAutoApprove,
          alwaysConfirm: cfg.routedAlwaysConfirm,
          soulId: cfg.routedSoulId,
          temperature: cfg.routedTemperature,
        };
    }
  }

  // 2. Reader-copilot auto-route + manual agent selection
  try {
    const config = resolveAgentConfig(
      ctx,
      isReaderWithItem ? "reader-copilot" : agentId || "",
    );
    if (config) {
      return {
        allowedTools: config.routedAllowedTools,
        autoApprove: config.routedAutoApprove,
        alwaysConfirm: config.routedAlwaysConfirm,
        soulId: config.routedSoulId,
        temperature: config.routedTemperature,
      };
    }
  } catch (e) {
    Zotero.debug("[Leadero] Agent lookup failed: " + e);
  }
  return fallback;
}

/** Save assistant result: content, timeline, progress, title generation. */
async function saveAssistantResult(
  ctx: BridgeContext,
  api: any,
  activeSid: string,
  soulId: string,
  result: any,
): Promise<void> {
  const isCancelled = (result as any)?.cancelled === true;
  const hasToolActions = (result?.actions?.length ?? 0) > 0;
  let saveContent = result?.content || "";
  if (!saveContent && hasToolActions && !isCancelled) {
    saveContent = getString("agent-tool-only-response");
  }
  // Cancelled turn with executed tools: persist a placeholder so the tool
  // timeline (write operations) is recoverable — otherwise session output
  // tracking would miss changes made before the user hit cancel.
  if (!saveContent && hasToolActions && isCancelled) {
    saveContent = getString("agent-cancelled-with-tools");
  }
  // Surface metadata fabrication warnings inline (MetadataVerifier result).
  // Skipped on cancel/empty to avoid appending to a placeholder.
  if (saveContent && !isCancelled) {
    saveContent = appendMetadataWarnings(
      saveContent,
      (result as any)?.metadataMismatches,
    );
    // Surface verification execution status (which layers ran / degradations),
    // so the user can distinguish "verified" from "not checked".
    saveContent = appendVerificationReport(
      saveContent,
      (result as any)?.verificationReport,
    );
  }
  if (saveContent) {
    const timeline = buildTimeline(
      result!.actions ?? [],
      result!.thinkingSteps ?? [],
      result!.thinkingStepTimestamps,
    );
    const progressSteps: ProgressStep[] = timeline.map((t: any) => ({
      type: t.type,
      content: t.content ?? "",
      name: t.name,
      args: t.args,
      result: t.result,
      success: t.success,
      status: t.status,
      subTimeline: t._subTimeline,
      completedAt: t.completedAt,
    }));
    await api.chat.addMessage(activeSid, soulId, "assistant", saveContent, {
      model: result!.modelId || undefined,
      tokens: result!.usage
        ? {
            prompt: result!.usage.promptTokens,
            completion: result!.usage.completionTokens,
            total: result!.usage.totalTokens,
            cacheRead: (result!.usage as any).cacheReadTokens,
            cacheWrite: (result!.usage as any).cacheWriteTokens,
            reasoning: (result!.usage as any).reasoningTokens,
          }
        : undefined,
      timeline,
      progressSteps,
      // Structured verification data for the VerificationPanel (React side).
      // The text banners above stay for source-mode/plain-text readers.
      // Mismatch list is capped — the panel renders at most 5 and uncapped
      // full-title entries would bloat per-message metadata JSON.
      verificationReport: (result as any)?.verificationReport,
      metadataMismatches: Array.isArray((result as any)?.metadataMismatches)
        ? (result as any).metadataMismatches.slice(0, 20)
        : (result as any)?.metadataMismatches,
    });
  }

  // Auto-generate session title (fire-and-forget, non-critical)
  chatHistoryStore
    .generateSessionTitle(activeSid)
    .then((title: any) => {
      if (title) {
        ctx.notify("progress", {
          type: "session_title_updated",
          sessionId: activeSid,
          title,
        });
      }
    })
    .catch(() => {
      // 标题生成失败是非关键路径：消息已发送成功，标题可在后续交互中补生成
    });

  ctx.notify("progress", { type: "execution_end", sessionId: activeSid });
}

/** Handle sendMessage execution errors (abort/cancel vs unexpected). */
async function handleSendMessageError(
  ctx: BridgeContext,
  api: any,
  activeSid: string,
  err: any,
): Promise<void> {
  if (err?.message?.includes("abort") || err?.message?.includes("cancel")) {
    ctx.notify("progress", { type: "execution_end", sessionId: activeSid });
    ctx.notify("progress", {
      type: "execution_cancelled",
      sessionId: activeSid,
    });
    return;
  }
  // Error event MUST fire regardless of whether addMessage succeeds,
  // otherwise the UI stays stuck in executing state.
  //
  // The persisted message is what the user actually sees (rendered by
  // MessageList), so it goes through the shared friendly mapping — config
  // gaps like "No AI provider configured" must render actionable guidance
  // ("open Settings → AI Models"), not a raw internal string. Unclassified
  // errors keep their original text (chat-error-with-detail shape).
  const displayText = (() => {
    const key = friendlyErrorKey(err?.message ?? "");
    if (key && key !== "chat-error-generic") {
      try {
        return getString(key as any);
      } catch {
        // Zotero integration: fall through to raw
      }
    }
    return `Error: ${err.message}`;
  })();
  try {
    await api.chat.addMessage(
      activeSid,
      ctx.getState().soulId,
      "error",
      displayText,
    );
  } catch {
    // Zotero integration: best-effort
  }
  ctx.notify("progress", {
    type: "error",
    sessionId: activeSid,
    error: err.message,
    info: { message: displayText },
  });
}

/** Handle sendMessage action */
export async function handleSendMessage(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const {
    content,
    sessionId: sid,
    attachments,
    _options,
    customInstructions,
    agentId,
  } = payload;
  const api = ctx.getApi();
  if (!api) return;

  const state = ctx.getState();
  const activeSid = sid || state.sessionId;

  // 1. Validate payload
  if (!validateSendPayload(content, attachments)) return;

  // 2. Check execution status
  const engine = agentEngineFactory.create(activeSid);
  if (
    await handleBusySession(
      ctx,
      engine,
      activeSid,
      state,
      api,
      content,
      attachments,
    )
  )
    return;

  try {
    // 3. Sync session if React switched
    await syncSessionIfNeeded(ctx, activeSid, state, api);
    await ctx.ensureSessionPersisted();

    // 4. Save user message
    await persistUserMessage(
      ctx,
      api,
      activeSid,
      ctx.getState().soulId,
      content,
      attachments,
    );
    ctx.notify("progress", { type: "execution_start", sessionId: activeSid });

    // 5. Load history
    const history: ChatMessage[] = await api.chat.getMessages(activeSid);

    // 6. Resolve session context
    const sessionContext = await loadSessionContext(ctx, activeSid, api);

    // 7. Parse attachments
    const attachResult = await parseAttachments(
      attachments,
      content,
      sessionContext,
    );
    const enrichedContent = attachResult.enrichedContent;
    const agentImages = attachResult.agentImages;
    const finalSessionContext = attachResult.sessionContext;

    // 8. Resolve agent routing
    const isReaderWithItem =
      ctx.isSidebarMode() && finalSessionContext?.itemId && !agentId;
    const { allowedTools, autoApprove, alwaysConfirm, soulId, temperature } =
      resolveRoutingConfig(ctx, isReaderWithItem, agentId, content);

    // Agent permissions are now pushed/popped inside AgentEngine.execute (stack-
    // based), so sub-agent nesting no longer clobbers the parent's layer.
    // setActiveSession is still needed for session-cache scoping in PermissionManager.
    PermissionManager.setActiveSession(activeSid);

    // 9. Execute agent
    // Rebuild history with tool-call context: assistant messages are enriched
    // with their persisted metadata.timeline so the agent retains cross-turn
    // tool memory (what it read/searched/analyzed in previous turns).
    const conversationHistory = rebuildHistoryWithToolContext(history);
    const result = await executeAgent(
      ctx,
      activeSid,
      enrichedContent,
      conversationHistory,
      finalSessionContext,
      agentImages.length > 0 ? agentImages : undefined,
      customInstructions,
      allowedTools,
      autoApprove,
      alwaysConfirm,
      soulId,
      temperature,
      "chat",
    );

    // 10. Save assistant result
    await saveAssistantResult(
      ctx,
      api,
      activeSid,
      ctx.getState().soulId,
      result,
    );
  } catch (err: any) {
    await handleSendMessageError(ctx, api, activeSid, err);
  }
  // Note: agent permission cleanup is now handled inside AgentEngine.execute's
  // finally block (stack-based pop). No clearAgentPermissions needed here.
}

/** Handle regenerateMessage action */
export async function handleRegenerateMessage(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { messageId, sessionId: sid } = payload || {};
  const api = ctx.getApi();
  if (!api) return;

  if (sid && sid !== ctx.getState().sessionId) {
    ctx.setState({ sessionId: sid });
    PermissionManager.clearSessionCache(sid);
  }

  const sessionId = ctx.getState().sessionId;

  try {
    await ctx.ensureSessionPersisted();

    const msgs = await api.chat.getMessages(sessionId);
    const targetIdx = msgs.findIndex((m: any) => m.id === messageId);
    if (targetIdx < 0) return;

    let userContent = "";
    for (let i = targetIdx - 1; i >= 0; i--) {
      if (msgs[i].role === "user") {
        userContent = msgs[i].content;
        break;
      }
    }
    if (!userContent) return;

    ctx.notify("progress", { type: "execution_start", sessionId });

    const history = rebuildHistoryWithToolContext(msgs.slice(0, targetIdx));

    const sessionContext = await loadSessionContext(ctx, sessionId, api);

    // Auto-route reader sidebar to reader-copilot
    const routing =
      ctx.isSidebarMode() && sessionContext?.itemId
        ? resolveAgentConfig(ctx, "reader-copilot")
        : undefined;

    const result = await executeAgent(
      ctx,
      sessionId,
      userContent,
      history,
      sessionContext,
      undefined,
      undefined,
      routing?.routedAllowedTools,
      routing?.routedAutoApprove,
      routing?.routedAlwaysConfirm,
      routing?.routedSoulId,
      routing?.routedTemperature,
      undefined,
    );

    if (result?.content) {
      const timeline = buildTimeline(
        result.actions ?? [],
        result.thinkingSteps ?? [],
        result.thinkingStepTimestamps,
      );
      const progressSteps: ProgressStep[] = timeline.map((t: any) => ({
        type: t.type,
        content: t.content ?? "",
        name: t.name,
        args: t.args,
        result: t.result,
        success: t.success,
        status: t.status,
        subTimeline: t._subTimeline,
        completedAt: t.completedAt,
      }));
      // Surface metadata fabrication warnings inline (same as main send path).
      let contentWithWarnings = appendMetadataWarnings(
        result.content,
        (result as any)?.metadataMismatches,
      );
      // Surface verification execution status (same as main send path) so the
      // user can distinguish "verified" from "not checked" on regenerated replies.
      contentWithWarnings = appendVerificationReport(
        contentWithWarnings,
        (result as any)?.verificationReport,
      );
      await api.chat.addMessage(
        sessionId,
        ctx.getState().soulId,
        "assistant",
        contentWithWarnings,
        {
          model: result.modelId || undefined,
          tokens: result.usage
            ? {
                prompt: result.usage.promptTokens,
                completion: result.usage.completionTokens,
                total: result.usage.totalTokens,
                cacheRead: (result.usage as any).cacheReadTokens,
                cacheWrite: (result.usage as any).cacheWriteTokens,
                reasoning: (result.usage as any).reasoningTokens,
              }
            : undefined,
          timeline,
          progressSteps,
          // Structured verification data for the VerificationPanel (React side).
          // Same 20-entry cap as the main send path — see note there.
          verificationReport: (result as any)?.verificationReport,
          metadataMismatches: Array.isArray((result as any)?.metadataMismatches)
            ? (result as any).metadataMismatches.slice(0, 20)
            : (result as any)?.metadataMismatches,
        },
      );
    }

    ctx.notify("progress", { type: "execution_end", sessionId });
  } catch (err: any) {
    if (err?.message?.includes("abort") || err?.message?.includes("cancel")) {
      ctx.notify("progress", { type: "execution_end", sessionId });
      return;
    }
    ctx.notify("progress", { type: "error", sessionId, error: err.message });
  }
  // Agent permission cleanup handled inside AgentEngine.execute (stack-based pop).
}

/** Handle steeringMessage action */
export async function handleSteeringMessage(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { content, sessionId: sid } = payload || {};
  if (!content?.trim()) return;

  // Sync sessionId from payload (same pattern as sendMessage)
  if (sid && sid !== ctx.getState().sessionId) {
    ctx.setState({ sessionId: sid });
    const session = await ctx
      .getApi()
      ?.session.getSession(sid)
      .catch(() => {
        // session 持久化查询失败不应阻塞 steering 消息发送
        return null;
      });
    if (session) ctx.setState({ sessionPersisted: true });
  }

  await ctx.ensureSessionPersisted();
  const text = content.trim();
  const state = ctx.getState();

  try {
    await ctx
      .getApi()
      ?.chat.addMessage(state.sessionId, state.soulId, "user", text);
    ctx.notify("progress", {
      type: "user_message_added",
      sessionId: state.sessionId,
    });
  } catch {
    // Zotero integration: notify error on save failure
    ctx.notify("progress", {
      type: "error",
      sessionId: state.sessionId,
      error: getString("chat-steering-save-failed"),
    });
  }

  ctx.setState({ steeringQueue: [...state.steeringQueue, text] });
}
