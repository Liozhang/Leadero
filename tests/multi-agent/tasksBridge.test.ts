import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import taskRegistry, { TaskRegistry } from '../../src/core/agent/TaskRegistry';
import { subscribeTaskRegistryToBridge } from '../../src/bridge/handlers/tasks';
import type { BridgeContext } from '../../src/bridge/handlers/BridgeContext';
import type { SubAgentTaskState } from '../../src/core/agent/TaskState';

/**
 * Tasks bridge integration tests.
 *
 * Covers:
 * - TaskRegistry.listAll() returns snapshot of all tasks
 * - subscribeTaskRegistryToBridge forwards TaskRegistry events to progress
 *   channel as tasks_update events
 * - unsubscribe correctly removes the subscriber (no leak)
 *
 * Note: subscribeTaskRegistryToBridge operates on the taskRegistry singleton,
 * so tests must call resetForTest() in beforeEach to avoid cross-test pollution.
 */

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

function makeCtx(): { ctx: BridgeContext; notifications: any[] } {
  const notifications: any[] = [];
  const ctx: BridgeContext = {
    getApi: () => null,
    notify: (_channel, event) => notifications.push(event),
    getState: () => ({
      sessionId: '',
      soulId: '',
      sessionPersisted: false,
      steeringQueue: [],
      activeResearchSessionId: null,
      isSidebarMode: false,
    }),
    setState: () => {},
    ensureSessionPersisted: async () => {},
    addSystemMessage: async () => {},
    isSidebarMode: () => false,
    recommendCancelFn: null,
  };
  return { ctx, notifications };
}

describe('TaskRegistry.listAll', () => {
  let registry: TaskRegistry;

  beforeEach(() => {
    registry = new TaskRegistry();
  });

  it('returns empty array when no tasks', () => {
    expect(registry.listAll()).toEqual([]);
  });

  it('returns snapshot of all registered tasks', () => {
    const t1 = makeTask('t1');
    const t2 = makeTask('t2', { status: 'running' });
    registry.register(t1);
    registry.register(t2);
    const all = registry.listAll();
    expect(all).toHaveLength(2);
    expect(all.map(t => t.id).sort()).toEqual(['t1', 't2']);
  });

  it('returns new array each call (registry internals not leaked by reference)', () => {
    registry.register(makeTask('t1'));
    registry.register(makeTask('t2'));
    const a1 = registry.listAll();
    const a2 = registry.listAll();
    // Different array identities — mutating the returned array (push/pop/sort)
    // must not affect registry state or subsequent calls.
    expect(a1).not.toBe(a2);
    expect(a1).toHaveLength(2);
    a1.pop();
    expect(registry.listAll()).toHaveLength(2);
  });

  it('reflects updates after listAll call', () => {
    registry.register(makeTask('t1'));
    registry.update('t1', { status: 'running' });
    const all = registry.listAll();
    expect(all[0].status).toBe('running');
  });
});

describe('subscribeTaskRegistryToBridge', () => {
  beforeEach(() => {
    taskRegistry.resetForTest();
  });

  afterEach(() => {
    taskRegistry.resetForTest();
    vi.useRealTimers();
  });

  it('forwards register events as tasks_update on progress channel', async () => {
    vi.useFakeTimers();
    const { ctx, notifications } = makeCtx();
    const unsub = subscribeTaskRegistryToBridge(ctx);

    taskRegistry.register(makeTask('t1'));
    // subscribeTaskRegistryToBridge wraps notify in setTimeout(0)
    await vi.advanceTimersByTimeAsync(0);

    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      type: 'tasks_update',
      event: { type: 'register', taskId: 't1' },
    });

    unsub();
  });

  it('forwards update and delete events', async () => {
    vi.useFakeTimers();
    const { ctx, notifications } = makeCtx();
    const unsub = subscribeTaskRegistryToBridge(ctx);

    taskRegistry.register(makeTask('t1', { status: 'completed' }));
    await vi.advanceTimersByTimeAsync(0);

    taskRegistry.update('t1', { description: 'updated' });
    await vi.advanceTimersByTimeAsync(0);

    taskRegistry.delete('t1');
    await vi.advanceTimersByTimeAsync(0);

    const types = notifications.map(n => n.event.type);
    expect(types).toEqual(['register', 'update', 'delete']);

    unsub();
  });

  it('unsubscribe stops forwarding events (no leak)', async () => {
    vi.useFakeTimers();
    const { ctx, notifications } = makeCtx();
    const unsub = subscribeTaskRegistryToBridge(ctx);

    taskRegistry.register(makeTask('t1'));
    await vi.advanceTimersByTimeAsync(0);
    expect(notifications).toHaveLength(1);

    unsub();

    taskRegistry.register(makeTask('t2'));
    await vi.advanceTimersByTimeAsync(0);
    // No new notification after unsubscribe
    expect(notifications).toHaveLength(1);
  });

  it('multiple subscriptions each receive events independently', async () => {
    vi.useFakeTimers();
    const { ctx: ctx1, notifications: n1 } = makeCtx();
    const { ctx: ctx2, notifications: n2 } = makeCtx();
    const unsub1 = subscribeTaskRegistryToBridge(ctx1);
    const unsub2 = subscribeTaskRegistryToBridge(ctx2);

    taskRegistry.register(makeTask('t1'));
    await vi.advanceTimersByTimeAsync(0);

    expect(n1).toHaveLength(1);
    expect(n2).toHaveLength(1);

    unsub1();
    unsub2();
  });
});
