import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TaskRegistry } from '../../src/core/agent/TaskRegistry';
import type { SubAgentTaskState } from '../../src/core/agent/TaskState';

function makeTask(id: string, overrides: Partial<SubAgentTaskState> = {}): SubAgentTaskState {
  return {
    id,
    type: 'sub_agent',
    status: 'pending',
    description: 'test',
    prompt: 'do',
    parentSessionId: 'p',
    childSessionId: 'c',
    agentConfigId: 'cfg',
    agentConfigName: 'Cfg',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe('TaskRegistry', () => {
  let registry: TaskRegistry;

  beforeEach(() => {
    registry = new TaskRegistry();
  });

  it('registers and retrieves tasks', () => {
    const t = makeTask('t1');
    registry.register(t);
    expect(registry.get('t1')).toEqual(t);
  });

  it('updates task state immutably', () => {
    registry.register(makeTask('t1'));
    const before = registry.get('t1');
    registry.update('t1', { status: 'running' });
    const after = registry.get('t1');
    expect(after?.status).toBe('running');
    expect(after).not.toBe(before); // 不可变：新对象
    expect(after?.updatedAt).toBeGreaterThanOrEqual(before!.updatedAt);
  });

  it('throws when updating non-existent task', () => {
    expect(() => registry.update('non-existent', { status: 'running' })).toThrow(/not found/);
  });

  it('notifies subscribers on register/update', () => {
    const events: string[] = [];
    registry.subscribe(e => events.push(e.type));
    registry.register(makeTask('t1'));
    registry.update('t1', { status: 'running' });
    expect(events).toEqual(['register', 'update']);
  });

  it('filters tasks by parent session', () => {
    registry.register(makeTask('t1', { parentSessionId: 'p1' }));
    registry.register(makeTask('t2', { parentSessionId: 'p1' }));
    registry.register(makeTask('t3', { parentSessionId: 'p2' }));
    expect(registry.getByParentSession('p1')).toHaveLength(2);
    expect(registry.getByParentSession('p2')).toHaveLength(1);
  });

  it('lists running tasks', () => {
    registry.register(makeTask('t1', { status: 'running' }));
    registry.register(makeTask('t2', { status: 'pending' }));
    registry.register(makeTask('t3', { status: 'completed' }));
    expect(registry.getRunning()).toHaveLength(1);
  });

  it('lists pending tasks', () => {
    registry.register(makeTask('t1', { status: 'pending' }));
    registry.register(makeTask('t2', { status: 'running' }));
    expect(registry.getPending()).toHaveLength(1);
  });

  it('counts running tasks', () => {
    registry.register(makeTask('t1', { status: 'running' }));
    registry.register(makeTask('t2', { status: 'running' }));
    registry.register(makeTask('t3', { status: 'pending' }));
    expect(registry.runningCount()).toBe(2);
  });

  it('unsubscribes correctly', () => {
    const events: string[] = [];
    const unsub = registry.subscribe(e => events.push(e.type));
    registry.register(makeTask('t1'));
    unsub();
    registry.register(makeTask('t2'));
    expect(events).toEqual(['register']);
  });

  it('deletes terminal task', () => {
    registry.register(makeTask('t1', { status: 'completed' }));
    registry.delete('t1');
    expect(registry.get('t1')).toBeUndefined();
  });

  it('refuses to delete non-terminal task', () => {
    registry.register(makeTask('t1', { status: 'running' }));
    expect(() => registry.delete('t1')).toThrow(/terminal/);
  });

  it('delete notifies subscribers', () => {
    const events: string[] = [];
    registry.subscribe(e => events.push(e.type));
    registry.register(makeTask('t1', { status: 'completed' }));
    registry.delete('t1');
    expect(events).toEqual(['register', 'delete']);
  });

  it('resetForTest clears everything', () => {
    registry.register(makeTask('t1'));
    registry.register(makeTask('t2'));
    registry.resetForTest();
    expect(registry.size()).toBe(0);
  });
});
