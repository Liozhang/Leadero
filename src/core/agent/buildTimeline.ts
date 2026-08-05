/**
 * buildTimeline — 把 AgentAction[] + thinkingSteps 交叉排列成 timeline。
 *
 * 从 bridge/handlers/sendMessage.ts 移入 core,以便 AgentOrchestrator
 * (core 层)也能复用,避免 core→bridge 循环依赖。
 *
 * timeline item 的 `_preState`/`_subTimeline` 为 UI-only meta
 * (不进 LLM 上下文),照搬同款透传通道。
 *
 * 当 actions 携带 completedAt 时,最终 timeline 会按完成时间排序,
 * 使并发工具按实际返回顺序呈现。
 */

/** Build interleaved timeline from actions and thinking steps */
export function buildTimeline(
  actions: any[],
  thinkingSteps: string[],
  thinkingStepTimestamps?: number[],
): any[] {
  const timeline: any[] = [];

  // Pair each thinking step with its timestamp (if available)
  const thinkingWithTs = thinkingSteps.map((content, idx) => ({
    type: 'thinking',
    content,
    completedAt: thinkingStepTimestamps?.[idx],
  }));

  // Convert actions to timeline items, preserving completedAt
  const actionItems = actions.map((a) => ({
    type: 'tool',
    id: a.toolCallId,
    name: a.toolName,
    args: a.arguments,
    result: a.result,
    success: a.success,
    status: a.success ? 'done' : 'error',
    completedAt: a.completedAt,
    _preState: a._preState,
    _subTimeline: a._subTimeline,
  }));

  // Interleave by iteration order first, then sort each bucket by completedAt.
  // This preserves the high-level iteration structure while ensuring
  // out-of-order tool completions are displayed chronologically.
  const actionsByIter = new Map<number, any[]>();
  for (const a of actionItems) {
    // Find original iteration from actions array
    const orig = actions.find((orig) => orig.toolCallId === a.id);
    const iter = orig?.iteration ?? 1;
    if (!actionsByIter.has(iter)) actionsByIter.set(iter, []);
    actionsByIter.get(iter)!.push(a);
  }

  const sortedIters = [...actionsByIter.keys()].sort((a, b) => a - b);
  for (let i = 0; i < sortedIters.length; i++) {
    if (i < thinkingWithTs.length) {
      timeline.push(thinkingWithTs[i]);
    }
    let iterActions = actionsByIter.get(sortedIters[i])!;
    // Sort actions within this iteration by completedAt (stable: undefined goes last)
    iterActions = iterActions.sort((a, b) => {
      const ta = a.completedAt ?? Number.MAX_SAFE_INTEGER;
      const tb = b.completedAt ?? Number.MAX_SAFE_INTEGER;
      if (ta !== tb) return ta - tb;
      // Stable: preserve original order for same timestamp
      return 0;
    });
    timeline.push(...iterActions);
  }
  for (let i = sortedIters.length; i < thinkingWithTs.length; i++) {
    timeline.push(thinkingWithTs[i]);
  }

  // Final chronological sort across all steps when at least some have timestamps.
  // This handles the case where tools from iteration N complete before thinking
  // of iteration N+1 is emitted (e.g., fast tool + slow model).
  const hasAnyTimestamp = timeline.some((s) => s.completedAt != null);
  if (hasAnyTimestamp) {
    timeline.sort((a, b) => {
      const ta = a.completedAt ?? Number.MAX_SAFE_INTEGER;
      const tb = b.completedAt ?? Number.MAX_SAFE_INTEGER;
      if (ta !== tb) return ta - tb;
      // Stable tie-break: preserve original order
      return 0;
    });
  }

  return timeline;
}
