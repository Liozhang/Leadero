/**
 * AgentOrchestrator — 子 agent 派发器（高层 API）。
 *
 * 职责：
 * 1. 创建子 AgentEngine（通过 AgentEngineFactory），标记 isSubAgent=true
 * 2. 注册 task 到 TaskRegistry
 * 3. 通过 ConcurrencyQueue 控制并发（上限从 pref 动态读取）
 * 4. 派发任务进度/完成/失败事件
 * 5. 返回结果给调用方（AgentTool）
 *
 * 子 agent 配置来源：
 * - 预设：调用方传 subagent_type，由 AgentTool 通过 AgentRouter.getAgent() 查找
 * - 从头配置：调用方直接传完整 AgentConfig（level='custom'）
 *
 * 不直接暴露给 LLM——LLM 通过 agent tool 调用。
 */

import agentEngineFactory from './AgentEngineFactory';
import { TaskRegistry } from './TaskRegistry';
import { ConcurrencyQueue } from './ConcurrencyQueue';
import { MAX_TASK_RESULT_CHARS } from './TaskState';
import type { SubAgentTaskState } from './TaskState';
import { emitTaskProgress, emitTaskCompleted, emitTaskFailed } from './taskEvents';
import { toErrorMessage } from '../../utils/error';
import { SUB_AGENT_DISALLOWED_TOOLS } from './subAgentConstants';
import { buildTimeline } from './buildTimeline';
// Re-export for convenience（外部使用 orchestrator 时不需要单独 import 常量）
export { SUB_AGENT_DISALLOWED_TOOLS };
import type { AgentConfig } from '../routing/types';

export interface DispatchInput {
  description: string;
  prompt: string;
  parentSessionId: string;
  /** 子 agent 配置（预设或自定义，由 AgentTool 准备好） */
  agentConfig: AgentConfig;
  /** 父 agent 当前 feature（子 agent 继承） */
  feature?: string;
}

export interface DispatchResult {
  taskId: string;
  status: 'completed' | 'failed' | 'cancelled';
  content: string;
  iterations: number;
  error?: string;
  /** 子 agent 内部工具调用时间线(供 UI 嵌套回看,不进 LLM) */
  subTimeline?: any[];
}

/**
 * 从子 agent 执行输出构建 sub timeline(供 UI 嵌套回看)。
 * output 不可用(执行前抛异常)时返回 undefined。
 */
function buildSubTimeline(output: any): any[] | undefined {
  if (!output) return undefined;
  const actions = output.actions;
  const thinkingSteps = output.thinkingSteps;
  const thinkingStepTimestamps = output.thinkingStepTimestamps;
  if (!Array.isArray(actions) && !Array.isArray(thinkingSteps)) return undefined;
  const tl = buildTimeline(
    actions ?? [],
    thinkingSteps ?? [],
    thinkingStepTimestamps,
  );
  return tl.length > 0 ? tl : undefined;
}

export class AgentOrchestrator {
  private queue: ConcurrencyQueue;

  constructor(
    private readonly registry: TaskRegistry,
  ) {
    this.queue = new ConcurrencyQueue();
  }

  async dispatch(input: DispatchInput): Promise<DispatchResult> {
    const taskId = `task_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const childSessionId = `child_${taskId}`;

    const task: SubAgentTaskState = {
      id: taskId,
      type: 'sub_agent',
      status: 'pending',
      description: input.description,
      prompt: input.prompt,
      parentSessionId: input.parentSessionId,
      childSessionId,
      agentConfigId: input.agentConfig.id,
      agentConfigName: input.agentConfig.name,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    this.registry.register(task);

    try {
      return await this.queue.enqueue(taskId, () => this.runSubAgent(taskId, childSessionId, input));
    } catch (e: unknown) {
      const errorMsg = toErrorMessage(e);
      this.registry.update(taskId, { status: 'failed', error: errorMsg });
      emitTaskFailed(taskId, input.parentSessionId, errorMsg);
      return { taskId, status: 'failed', content: '', iterations: 0, error: errorMsg };
    }
  }

  private async runSubAgent(
    taskId: string,
    childSessionId: string,
    input: DispatchInput,
  ): Promise<DispatchResult> {
    // 用户在 pending 阶段已 cancel：runSubAgent 被拉起时跳过执行
    const current = this.registry.get(taskId);
    if (current?.status === 'cancelled') {
      return { taskId, status: 'cancelled', content: '', iterations: 0 };
    }

    this.registry.update(taskId, {
      status: 'running',
      progress: {
        iteration: 0,
        toolUseCount: 0,
        tokenCount: 0,
        startedAt: Date.now(),
      },
    });

    const engine = agentEngineFactory.create(childSessionId);

    // 标记为子 agent（toolExecutor 会基于此拒绝 agent 工具调用 — 双层防护）
    engine.setIsSubAgent?.(true);

    // 过滤工具集（第一层：白名单过滤）
    const configTools = input.agentConfig.tools ?? [];
    const allowedTools = configTools.filter(t => !SUB_AGENT_DISALLOWED_TOOLS.has(t));

    // 构造 system prompt（从 AgentConfig.soul.systemPrompt）
    const customInstructions = input.agentConfig.soul?.systemPrompt ?? '';

    let output;
    try {
      output = await engine.execute({
        message: input.prompt,
        soulId: input.agentConfig.soulId,
        mode: 'agent',
        conversationHistory: [],
        customInstructions,
        context: { sessionId: childSessionId },
        feature: input.feature ?? 'subagent',
        allowedTools: allowedTools.length > 0 ? allowedTools : undefined,
        agentAutoApprove: input.agentConfig.permissions?.autoApprove,
        agentAlwaysConfirm: input.agentConfig.permissions?.alwaysConfirm,
        ...(input.agentConfig.temperature !== undefined ? { agentTemperature: input.agentConfig.temperature } : {}),
        onIteration: (iteration, info) => {
          this.registry.update(taskId, {
            progress: {
              iteration,
              toolUseCount: info.tools?.length ?? 0,
              tokenCount: 0,
              // L-2: do NOT overwrite startedAt here — it is the task's
              // launch timestamp (TaskState.ts); re-writing it per iteration
              // corrupted the field for any future consumer computing duration.
              lastActivity: info.tools?.[info.tools.length - 1]?.name,
            },
          });
          emitTaskProgress(taskId, input.parentSessionId, {
            iteration,
            toolUseCount: info.tools?.length ?? 0,
            tokenCount: 0,
          });
        },
      });
    } catch (e: unknown) {
      // engine.execute 抛出（非 AgentEngine 内部捕获的错误）
      const errorMsg = toErrorMessage(e);
      this.registry.update(taskId, { status: 'failed', error: errorMsg });
      emitTaskFailed(taskId, input.parentSessionId, errorMsg);
      agentEngineFactory.destroy(childSessionId);
      return { taskId, status: 'failed', content: '', iterations: 0, error: errorMsg };
    }

    if (output.cancelled) {
      const subTimeline = buildSubTimeline(output);
      this.registry.update(taskId, { status: 'cancelled', userCancelled: true, notified: false });
      emitTaskFailed(taskId, input.parentSessionId, 'Task cancelled');
      agentEngineFactory.destroy(childSessionId);
      return { taskId, status: 'cancelled', content: '', iterations: output.iterations, subTimeline };
    }

    if (output.error) {
      const subTimeline = buildSubTimeline(output);
      this.registry.update(taskId, { status: 'failed', error: output.error, notified: false });
      emitTaskFailed(taskId, input.parentSessionId, output.error);
      agentEngineFactory.destroy(childSessionId);
      return { taskId, status: 'failed', content: '', iterations: output.iterations, error: output.error, subTimeline };
    }

    const result = (output.content ?? '').slice(0, MAX_TASK_RESULT_CHARS);
    const subTimeline = buildSubTimeline(output);

    this.registry.update(taskId, {
      status: 'completed',
      result,
      notified: false,
      progress: {
        iteration: output.iterations,
        toolUseCount: 0,
        tokenCount: output.usage?.totalTokens ?? 0,
        // L-2: startedAt = launch timestamp; not overwritten on completion.
      },
    });

    emitTaskCompleted(taskId, input.parentSessionId, result);
    agentEngineFactory.destroy(childSessionId);

    return { taskId, status: 'completed', content: result, iterations: output.iterations, subTimeline };
  }

  /**
   * 取消任务（用户主动操作）。
   *
   * - running：通过子 engine.cancelExecution() 触发主循环退出
   * - pending：直接标记 cancelled，runSubAgent 拉起时跳过执行
   * - 已终态：拒绝（返回 reason）
   *
   * @returns cancelled=true 表示已成功标记取消；cancelled=false 时 reason 说明原因
   */
  cancel(taskId: string): { cancelled: boolean; reason?: string } {
    const task = this.registry.get(taskId);
    if (!task) {
      return { cancelled: false, reason: 'Task not found' };
    }

    if (task.status === 'completed' || task.status === 'failed' || task.status === 'cancelled') {
      return { cancelled: false, reason: `Task already ${task.status}` };
    }

    if (task.status === 'running') {
      // 通过 childSessionId 找到子 engine，调 cancelExecution
      const engine = agentEngineFactory.get(task.childSessionId);
      if (engine) {
        engine.cancelExecution();
        // 状态由 AgentEngine.execute 返回后由 runSubAgent 的 output.cancelled 分支设置
        return { cancelled: true };
      }
      // engine 已不存在（异常），强制标记
    }

    // pending 或 engine 已失效：直接标记 cancelled（runSubAgent guard 会跳过）
    this.registry.update(taskId, {
      status: 'cancelled',
      userCancelled: true,
      notified: false,
    });
    emitTaskFailed(taskId, task.parentSessionId, 'Task cancelled by user');
    return { cancelled: true };
  }
}

// 默认单例 orchestrator
let defaultOrchestrator: AgentOrchestrator | null = null;

export function getDefaultOrchestrator(registry: TaskRegistry): AgentOrchestrator {
  if (!defaultOrchestrator) {
    defaultOrchestrator = new AgentOrchestrator(registry);
  }
  return defaultOrchestrator;
}
