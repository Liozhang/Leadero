/**
 * agent tool handler — dispatches a sub-agent via AgentOrchestrator.
 *
 * Two mutually exclusive modes (validated in executeAgentTool):
 * 1. subagent_type: reference a preset AgentConfig via AgentRouter.getAgent
 * 2. system_prompt + tools + temperature: build an inline 'custom' AgentConfig
 *
 * Output: the sub-agent's final text (already truncated to MAX_TASK_RESULT_CHARS
 * by AgentOrchestrator).
 *
 * Synchronous wait; run_in_background is not supported yet.
 *
 * NOTE: This module re-exports executeAgentTool so the registry aggregator
 * (registry.ts) picks it up with the standard handler-shape pattern while
 * tests can import the typed entry point directly.
 */

import type { AgentConfig } from '../../../../routing/types';
import type { ToolExecutionResult } from '../../../../../types/tool';
import { toErrorMessage } from '../../../../../utils/error';

export interface AgentToolArgs {
  description: string;
  prompt: string;
  /** Preset sub-agent type id (resolved via AgentRouter.getAgent) */
  subagent_type?: string;
  /** Inline mode: sub-agent system prompt */
  system_prompt?: string;
  /** Inline mode: tool allowlist */
  tools?: string[];
  /** Inline mode: temperature */
  temperature?: number;
}

export interface AgentToolContext {
  sessionId?: string;
  soulId?: string;
  feature?: string;
}

/**
 * Execute the agent tool.
 *
 * Returns a ToolExecutionResult-compatible object so it can flow through the
 * builtin handler registry unchanged.
 */
export async function executeAgentTool(
  args: AgentToolArgs,
  context: AgentToolContext,
): Promise<ToolExecutionResult> {
  const { description, prompt, subagent_type, system_prompt } = args;
  const parentSessionId = context.sessionId ?? '__main__';

  if (!prompt || typeof prompt !== 'string') {
    return {
      success: false,
      data: '',
      error: '[invalid_arguments] agent tool requires "prompt"',
      _errorType: 'invalid_arguments',
    };
  }

  // Mutually exclusive mode check
  if (subagent_type && system_prompt) {
    return {
      success: false,
      data: '',
      error: '[invalid_arguments] Use either subagent_type OR system_prompt, not both',
      _errorType: 'invalid_arguments',
    };
  }

  // Resolve AgentConfig from args
  let agentConfig: AgentConfig;
  try {
    agentConfig = await resolveAgentConfig(args, context.soulId);
  } catch (e: unknown) {
    return {
      success: false,
      data: '',
      error: `[invalid_arguments] ${toErrorMessage(e)}`,
      _errorType: 'invalid_arguments',
    };
  }

  const { getDefaultOrchestrator } = await import('../../../../agent/AgentOrchestrator');
  const { default: taskRegistry } = await import('../../../../agent/TaskRegistry');
  const orchestrator = getDefaultOrchestrator(taskRegistry);
  const beforePending = orchestrator['queue'].pendingCount();

  let result;
  try {
    result = await orchestrator.dispatch({
      description: typeof description === 'string' ? description : 'sub-agent task',
      prompt,
      parentSessionId,
      agentConfig,
      feature: context.feature,
    });
  } catch (e: unknown) {
        const msg = toErrorMessage(e);
    return {
      success: false,
      data: '',
      error: `[execution_failed] ${msg}`,
      _errorType: 'execution_failed',
    };
  }

  const queueNotice =
    beforePending > 0
      ? `[queued: waited for ${beforePending} task(s) to finish]\n`
      : '';

  if (result.status === 'completed') {
    return { success: true, data: queueNotice + result.content, _subTimeline: result.subTimeline };
  }

  if (result.status === 'cancelled') {
    return {
      success: false,
      data: '',
      error: '[sub_agent_cancelled] task was cancelled',
      _errorType: 'execution_failed',
      _subTimeline: result.subTimeline,
    };
  }

  return {
    success: false,
    data: '',
    error: `[sub_agent_failed] ${result.error ?? 'unknown error'}`,
    _errorType: 'execution_failed',
    _subTimeline: result.subTimeline,
  };
}

/** Convert LLM-supplied args into a fully-formed AgentConfig. */
async function resolveAgentConfig(args: AgentToolArgs, fallbackSoulId?: string): Promise<AgentConfig> {
  const { default: agentRouter } = await import('../../../../routing/AgentRouter');
  // Mode 1: preset reference
  if (args.subagent_type) {
    const preset = agentRouter.getAgent(args.subagent_type);
    if (!preset) {
      throw new Error(
        `Unknown subagent_type: "${args.subagent_type}". Register via AgentRouter first.`,
      );
    }
    return preset;
  }

  // Mode 2: inline config
  if (!args.system_prompt || typeof args.system_prompt !== 'string') {
    throw new Error('Either subagent_type or system_prompt must be provided');
  }

  const preview = args.system_prompt.slice(0, 30).replace(/\s+/g, ' ').trim();
  return {
    id: `inline-${Date.now()}`,
    name: preview
      ? `Inline: ${preview}${preview.length < args.system_prompt.length ? '...' : ''}`
      : 'Inline Custom Agent',
    soulId: fallbackSoulId ?? 'default',
    tools: args.tools,
    temperature: args.temperature,
    level: 'custom',
    soul: {
      personality: '',
      systemPrompt: args.system_prompt,
    },
  };
}

/**
 * Registry-facing handler object. Keyed by the handler name used in
 * definitions/agent.ts (currently `agentDispatch`).
 *
 * Captures `this` invocation pattern used by ToolManager:
 * `(executeTool as any)[handler].call(executeTool, args)` — the `this` binding
 * is the executeTool aggregator, which we don't need, so we ignore it.
 */
const handlers = {
  async agentDispatch(args: AgentToolArgs, context?: AgentToolContext): Promise<any> {
    return executeAgentTool(args, context ?? {});
  },
};

export default handlers;
