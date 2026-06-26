import { describe, it, expect } from 'vitest';
import {
  isSubAgentTask,
  isTerminalStatus,
  MAX_TASK_RESULT_CHARS,
  type SubAgentTaskState,
  type TaskStatus,
} from '../../src/core/agent/TaskState';

describe('TaskState', () => {
  it('recognizes sub_agent task type', () => {
    const t: SubAgentTaskState = {
      id: 'task-1',
      type: 'sub_agent',
      status: 'pending',
      description: 'test task',
      prompt: 'do something',
      parentSessionId: 'parent-s',
      childSessionId: 'child-s',
      agentConfigId: 'paper-explorer',
      agentConfigName: 'Paper Explorer',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    expect(isSubAgentTask(t)).toBe(true);
  });

  it('rejects non-sub_agent tasks', () => {
    const t = { id: 'x', type: 'other', status: 'pending' } as any;
    expect(isSubAgentTask(t)).toBe(false);
  });

  it('rejects null/undefined', () => {
    expect(isSubAgentTask(null)).toBe(false);
    expect(isSubAgentTask(undefined)).toBe(false);
    expect(isSubAgentTask({})).toBe(false);
  });

  it('TaskStatus covers all lifecycle states', () => {
    const statuses: TaskStatus[] = [
      'pending', 'running', 'completed', 'failed', 'cancelled',
    ];
    expect(new Set(statuses).size).toBe(5);
  });

  it('isTerminalStatus identifies terminal states', () => {
    expect(isTerminalStatus('completed')).toBe(true);
    expect(isTerminalStatus('failed')).toBe(true);
    expect(isTerminalStatus('cancelled')).toBe(true);
    expect(isTerminalStatus('pending')).toBe(false);
    expect(isTerminalStatus('running')).toBe(false);
  });

  it('MAX_TASK_RESULT_CHARS is positive integer', () => {
    expect(MAX_TASK_RESULT_CHARS).toBeGreaterThan(0);
    expect(Number.isInteger(MAX_TASK_RESULT_CHARS)).toBe(true);
  });
});
