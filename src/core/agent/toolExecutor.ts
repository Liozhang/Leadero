import type { IAgentEngine } from "./agentTypes";
import progressTracker from "../progress/ProgressTracker";
import permissionManager, {
  PermissionManager,
} from "../security/PermissionManager";
import toolManager, { ToolManager } from "../tool/ToolManager";
import { getString } from "../../utils/locale";
import { extractErrorMessage } from "./agentErrors";
import { SUB_AGENT_DISALLOWED_TOOLS } from "./subAgentConstants";
import { agentEvents, STREAM_EVENTS } from "./AgentEventBus";
import { MCPManager } from "../mcp/MCPManager";

// ── Tool result truncation ─────────────────────────────

const TOOL_RESULT_LIMIT = 12000;
const HIGH_VALUE_TOOL_LIMIT = 20000;
const ROUND_TOOL_BUDGET = 50000;

/** Categories whose results are high-value and deserve a larger truncation budget. */
const HIGH_VALUE_CATEGORIES = new Set([
  "read",
  "analysis",
  "search",
  "synthesis",
]);

/**
 * Truncate a tool result string to fit within the configured budget.
 * High-value tools (by category) get a larger limit.
 * Output keeps the first 60% and last 40% with a notice in between.
 */
export function truncateToolResult(result: string, toolName: string): string {
  let isHighValue = false;
  try {
    const tool = toolManager.getTool(toolName);
    if (tool?.category && HIGH_VALUE_CATEGORIES.has(tool.category)) {
      isHighValue = true;
    }
  } catch (e) {
    Zotero.debug("[Leadero] truncateToolResult: toolManager.getTool(" + toolName + ") failed: " + e);
  }
  const limit = isHighValue ? HIGH_VALUE_TOOL_LIMIT : TOOL_RESULT_LIMIT;
  if (result.length <= limit) return result;
  const head = Math.floor(limit * 0.6);
  const tail = limit - head;
  return (
    result.slice(0, head) +
    `\n\n... [truncated: ${result.length} chars total, showing first ${head} and last ${tail}] ...\n\n` +
    result.slice(-tail)
  );
}

/**
 * Splits toolCalls into batches of `concurrency` size, runs each batch in parallel.
 * Write tools requiring approval are approved sequentially within a batch
 * to avoid approval card race conditions.
 *
 * When `onToolComplete` is provided, it is called after each individual tool
 * finishes (success or failure), enabling real-time progress updates instead
 * of waiting for the entire batch to complete.
 */
export async function runToolCallsConcurrently(
  engine: IAgentEngine,
  toolCalls: Array<{ id: string; name: string; arguments: string }>,
  concurrency: number,
  execute: (tc: { id: string; name: string; arguments: string }, signal?: AbortSignal) => Promise<{
    success: boolean;
    data?: any;
    error?: string;
    _preState?: any;
    _subTimeline?: any;
  }>,
  onToolComplete?: (
    completedIndex: number,
    result: {
      name: string;
      success: boolean;
      result: string;
      arguments: any;
      completedAt: number;
    },
  ) => void,
  onIdleReset?: () => void,
  sessionId?: string,
): Promise<
  Array<{
    id: string;
    name: string;
    arguments: any;
    result: string;
    success: boolean;
    _preState?: any;
    _subTimeline?: any;
    completedAt: number;
  }>
> {
  const results: Array<{
    id: string;
    name: string;
    arguments: any;
    result: string;
    success: boolean;
    _preState?: any;
    _subTimeline?: any;
    completedAt: number;
  }> = [];

  // Track per-tool start times so we can emit duration in TOOL_END.
  const startTimes = new Map<string, number>();

  for (let i = 0; i < toolCalls.length; i += concurrency) {
    if (engine.isCancelled()) break;

    const batch = toolCalls.slice(i, i + concurrency);

    // Pre-approve write tools sequentially (avoids approval card being overwritten)
    // Track which tools were blocked (not approved) separately from cancelled.
    // Blocked tools get a rejection error result but do NOT cancel the entire
    // execution — the agent can read the rejection and try an alternative approach.
    const approvedIds = new Set<string>();
    const blockedIds = new Set<string>();
    for (const tc of batch) {
      if (engine.isCancelled()) break;
      // 双层递归防护：子 agent 不允许调用 agent 工具
      // （第一层是 AgentOrchestrator 的工具白名单过滤，这里是兜底，
      //   防止 LLM 幻觉调用或通过 MCP 间接派发）
      if (engine.isSubAgent?.() && SUB_AGENT_DISALLOWED_TOOLS.has(tc.name)) {
        blockedIds.add(tc.id);
        continue;
      }
      // H8: enforce the phase tool allowlist at dispatch time. The allowlist
      // filter in AgentExecutionLoop only governs which tool DEFINITIONS are
      // advertised to the LLM — without this check a hallucinated call to a
      // non-whitelisted builtin tool would still execute. MCP tools are exempt
      // (separately governed by their own server permissions).
      const phaseAllowlist = engine.getAllowedTools?.();
      if (
        phaseAllowlist &&
        phaseAllowlist.size > 0 &&
        !phaseAllowlist.has(tc.name) &&
        !MCPManager.instance?.isMCPTool(tc.name)
      ) {
        blockedIds.add(tc.id);
        continue;
      }
      if (
        ToolManager.isWriteTool(tc.name) &&
        !PermissionManager.TOOL_APPROVAL_EXCLUDED.has(tc.name)
      ) {
        // Reset idle timer before waiting for user approval to prevent timeout
        onIdleReset?.();
        const approved = await permissionManager.checkToolApproval(
          tc.name,
          tc.arguments,
          engine.getApprovalUICallback(),
        );
        if (!approved) {
          blockedIds.add(tc.id);
          continue;
        }
      }
      approvedIds.add(tc.id);
    }

    const batchResults = await Promise.all(
      batch.map(async (tc, batchIdx) => {
        const globalIdx = i + batchIdx;

        // Tool was blocked — return rejection as tool result so the
        // agent can see it and choose an alternative approach.
        if (blockedIds.has(tc.id)) {
          // 区分子 agent 递归阻止 vs 用户阻止，便于上游诊断
          const isSubAgentBlocked =
            engine.isSubAgent?.() && SUB_AGENT_DISALLOWED_TOOLS.has(tc.name);
          const blockedResult = {
            id: tc.id,
            name: tc.name,
            arguments: {},
            result: isSubAgentBlocked
              ? `[permission_denied] sub-agent cannot dispatch further sub-agents.`
              : `[permission_denied] User blocked execution of "${tc.name}". You should try a different approach or explain to the user why this tool is needed.`,
            success: false,
            completedAt: Date.now(),
          };
          let parsedArgs;
          try {
            parsedArgs = JSON.parse(tc.arguments);
          } catch (e) {
            Zotero.debug("[Leadero] runToolCallsConcurrently: blocked tool args JSON.parse failed (id=" + tc.id + "): " + e);
            parsedArgs = { raw: tc.arguments };
          }
          onToolComplete?.(globalIdx, {
            name: tc.name,
            success: false,
            result: blockedResult.result,
            arguments: parsedArgs,
            completedAt: blockedResult.completedAt,
          });
          return blockedResult;
        }

        // M-3: cancellation takes precedence over pre-approval. The old
        // `!approvedIds.has(tc.id)` exemption let WRITE tools execute after
        // the user pressed cancel, contradicting the cancel semantics.
        if (engine.isCancelled()) {
          const cancelledResult = {
            id: tc.id,
            name: tc.name,
            arguments: {},
            result:
              "[permission_denied] Cancelled: previous operation was blocked by user",
            success: false,
            completedAt: Date.now(),
          };
          onToolComplete?.(globalIdx, {
            name: tc.name,
            success: false,
            result: cancelledResult.result,
            arguments: {},
            completedAt: cancelledResult.completedAt,
          });
          return cancelledResult;
        }

        const progressId = progressTracker.start({
          type: "tool",
          name: tc.name,
          message: getString("agent-executing", { args: { name: tc.name } }),
        });

        // Pi-style: emit tool_start before execution so UI can show spinner
        const toolStartTime = Date.now();
        startTimes.set(tc.id, toolStartTime);
        agentEvents.emit(STREAM_EVENTS.TOOL_START, {
          sessionId: sessionId,
          toolCallId: tc.id,
          toolName: tc.name,
          arguments: tc.arguments,
        });

        try {
          const toolConfig = toolManager.getTool(tc.name);
          const noTimeout = toolConfig?.noTimeout ?? false;
          let result: any;
          if (noTimeout) {
            // Sub-agent dispatch ("agent" tool) and other noTimeout tools run
            // without the global tool-execution timeout. Their internal tool
            // calls each have their own per-call timeout, so there is no risk
            // of an infinite wait here.
            result = await execute(tc);
          } else {
            const TOOL_TIMEOUT_MS = 300_000; // 5 min — same as ApprovalCard auto-timeout
            let timeoutId: ReturnType<typeof setTimeout>;
            // M-2: abort on race timeout so cancellable executions (process
            // tools like execute-code) actually STOP instead of running on
            // invisibly after their result was already discarded.
            const controller = new AbortController();
            result = await Promise.race([
              execute(tc, controller.signal),
              new Promise<never>((_, reject) => {
                timeoutId = setTimeout(
                  () => {
                    controller.abort();
                    reject(
                      new Error(
                        `Tool "${tc.name}" timed out after ${TOOL_TIMEOUT_MS / 1000}s`,
                      ),
                    );
                  },
                  TOOL_TIMEOUT_MS,
                );
              }),
            ]);
            clearTimeout(timeoutId!);
          }
          progressTracker.complete(
            progressId,
            result.success ? getString("common-done") : undefined,
          );

          let parsedArgs;
          try {
            parsedArgs = JSON.parse(tc.arguments);
          } catch (e) {
            Zotero.debug("[Leadero] runToolCallsConcurrently: tool args JSON.parse failed (id=" + tc.id + "): " + e);
            parsedArgs = { raw: tc.arguments };
          }

          const completedAt = Date.now();
          const toolResult = {
            id: tc.id,
            name: tc.name,
            arguments: parsedArgs,
            result: result.success
              ? truncateToolResult(
                  typeof result.data === "string"
                    ? result.data
                    : JSON.stringify(result.data),
                  tc.name,
                )
              : truncateToolResult(
                  result.error ||
                    `Tool "${tc.name}" failed with no error message`,
                  tc.name,
                ),
            success: result.success,
            _preState: result._preState,
            _subTimeline: result._subTimeline,
            completedAt,
          };

          onToolComplete?.(globalIdx, {
            name: tc.name,
            success: result.success,
            result: toolResult.result,
            arguments: parsedArgs,
            completedAt,
          });

          // Pi-style: emit tool_end after completion so UI can update status
          // Include duration so the frontend can show "took X.Xs".
          const startTime = startTimes.get(tc.id);
          agentEvents.emit(STREAM_EVENTS.TOOL_END, {
            sessionId,
            toolCallId: tc.id,
            toolName: tc.name,
            result: toolResult.result,
            isError: !result.success,
            completedAt,
            duration: startTime != null ? completedAt - startTime : undefined,
          });

          // C-Bug2: Reset idle timer after tool execution completes.
          // Without this, long-running tools (>idleTimeoutMs) cause the pipeline
          // to cancel during the NEXT LLM call because the idle timer wasn't reset.
          onIdleReset?.();

          startTimes.delete(tc.id);
          return toolResult;
        } catch (e: any) {
          progressTracker.fail(progressId, String(e));
          const completedAt = Date.now();
          const errorResult = {
            id: tc.id,
            name: tc.name,
            arguments: {},
            result: `[execution_failed] Error: ${extractErrorMessage(e)}`,
            success: false,
            completedAt,
          };
          onToolComplete?.(globalIdx, {
            name: tc.name,
            success: false,
            result: errorResult.result,
            arguments: {},
            completedAt,
          });

          // Pi-style: emit tool_end on error too
          const startTime = startTimes.get(tc.id);
          agentEvents.emit(STREAM_EVENTS.TOOL_END, {
            sessionId,
            toolCallId: tc.id,
            toolName: tc.name,
            result: errorResult.result,
            isError: true,
            completedAt,
            duration: startTime != null ? completedAt - startTime : undefined,
          });

          // C-Bug2: Reset idle timer after tool execution fails too.
          onIdleReset?.();

          startTimes.delete(tc.id);
          return errorResult;
        }
      }),
    );

    results.push(...batchResults);
  }

  return results;
}

/** Round tool result budget threshold. Re-exported so callers can compare. */
export { ROUND_TOOL_BUDGET };
