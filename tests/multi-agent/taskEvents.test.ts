import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { agentEvents } from '../../src/core/agent/AgentEventBus';
import {
  emitTaskCompleted,
  emitTaskProgress,
  emitTaskFailed,
  emitTaskCancelled,
} from '../../src/core/agent/taskEvents';

/**
 * taskEvents 测试。
 *
 * AgentEventBus 的 handler 签名是 (event, data) => void，
 * 所以 handler 内部只存 data 部分。
 */
describe('taskEvents', () => {
  let events: any[];
  let handler: (event: string, data: any) => void;

  beforeEach(() => {
    events = [];
    handler = (_event, data) => events.push(data);
  });

  // 清理 listener，避免跨测试污染（AgentEventBus 是模块级单例）
  afterEach(() => {
    agentEvents.off('task:completed', handler);
    agentEvents.off('task:progress', handler);
    agentEvents.off('task:failed', handler);
    agentEvents.off('task:cancelled', handler);
  });

  it('emits task:completed event', () => {
    agentEvents.on('task:completed', handler);
    emitTaskCompleted('task-1', 'session-x', 'final result');
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      taskId: 'task-1',
      parentSessionId: 'session-x',
      result: 'final result',
    });
  });

  it('emits task:progress event', () => {
    agentEvents.on('task:progress', handler);
    emitTaskProgress('task-1', 'session-x', {
      iteration: 2,
      toolUseCount: 5,
      tokenCount: 1000,
    });
    expect(events).toHaveLength(1);
    expect(events[0].progress.iteration).toBe(2);
    expect(events[0].progress.toolUseCount).toBe(5);
  });

  it('emits task:failed event', () => {
    agentEvents.on('task:failed', handler);
    emitTaskFailed('task-1', 'session-x', 'network error');
    expect(events[0].error).toBe('network error');
  });

  it('emits task:cancelled event', () => {
    agentEvents.on('task:cancelled', handler);
    emitTaskCancelled('task-1', 'session-x');
    expect(events[0]).toEqual({
      taskId: 'task-1',
      parentSessionId: 'session-x',
    });
  });

  it('events carry parentSessionId for routing', () => {
    agentEvents.on('task:completed', handler);
    emitTaskCompleted('t1', 'parent-s', 'r');
    expect(events[0].parentSessionId).toBe('parent-s');
  });
});
