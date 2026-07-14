/**
 * buildTimeline — 把 AgentAction[] + thinkingSteps 交叉排列成 timeline。
 *
 * 从 bridge/handlers/sendMessage.ts 移入 core,以便 AgentOrchestrator
 * (core 层)也能复用,避免 core→bridge 循环依赖。
 *
 * timeline item 的 `_preState`/`_subTimeline` 为 UI-only meta
 * (不进 LLM 上下文),照搬同款透传通道。
 */

/** Build interleaved timeline from actions and thinking steps */
export function buildTimeline(actions: any[], thinkingSteps: string[]): any[] {
  const timeline: any[] = [];
  const actionsByIter = new Map<number, any[]>();
  for (const a of actions) {
    const iter = a.iteration ?? 1;
    if (!actionsByIter.has(iter)) actionsByIter.set(iter, []);
    actionsByIter.get(iter)!.push(a);
  }
  const sortedIters = [...actionsByIter.keys()].sort((a, b) => a - b);
  for (let i = 0; i < sortedIters.length; i++) {
    if (i < thinkingSteps.length) {
      timeline.push({ type: 'thinking', content: thinkingSteps[i] });
    }
    for (const a of actionsByIter.get(sortedIters[i])!) {
      timeline.push({
        type: 'tool',
        id: a.toolCallId,
        name: a.toolName,
        args: a.arguments,
        result: a.result,
        success: a.success,
        status: a.success ? 'done' : 'error',
        _preState: a._preState,
        _subTimeline: a._subTimeline,
      });
    }
  }
  for (let i = sortedIters.length; i < thinkingSteps.length; i++) {
    timeline.push({ type: 'thinking', content: thinkingSteps[i] });
  }
  return timeline;
}
