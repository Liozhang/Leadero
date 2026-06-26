/**
 * 子 agent 不允许调用的工具集合。
 * 由 AgentOrchestrator（Task 3.3）和 toolExecutor（Task 3.5）共同使用。
 *
 * 单独提取到此文件避免循环依赖：
 * - AgentOrchestrator（Task 3.3）会从这里 import
 * - toolExecutor（Task 3.5）也会从这里 import
 */
export const SUB_AGENT_DISALLOWED_TOOLS = new Set<string>([
  'agent', // 防止递归派发
]);
