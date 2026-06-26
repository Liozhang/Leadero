import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock AgentEngine 避免拉起依赖链（与 AgentEngineFactory.test.ts 同模式）
const counter = vi.hoisted(() => ({ value: 0 }));

vi.mock('../../src/core/agent/AgentEngine', () => ({
  AgentEngine: class MockAgentEngine {
    readonly id: number;
    constructor() { this.id = ++counter.value; }
    getState() { return { status: 'idle' as const, currentIteration: 0 }; }
  },
}));

import { AgentEngineFactory, MAIN_SESSION_ID } from '../../src/core/agent/AgentEngineFactory';
import { AgentSessionManager } from '../../src/core/agent/AgentSessionManager';

describe('Phase 1: multi-instance integration', () => {
  beforeEach(() => {
    AgentEngineFactory.reset();
    counter.value = 0;
  });

  it('main engine and factory-created engines are independent', () => {
    const main1 = AgentEngineFactory.getMain();
    const main2 = AgentEngineFactory.getMain();
    expect(main1).toBe(main2); // main 是单例

    const a = AgentEngineFactory.create('s-a');
    const b = AgentEngineFactory.create('s-b');
    expect(a).not.toBe(main1);
    expect(b).not.toBe(main1);
    expect(a).not.toBe(b);
  });

  it('two engines have independent state', () => {
    const a = AgentEngineFactory.create('s-a');
    const b = AgentEngineFactory.create('s-b');
    expect(a.getState().status).toBe('idle');
    expect(b.getState().status).toBe('idle');
    expect((a as any).id).not.toBe((b as any).id);
  });

  it('SessionManager tracks leaders per session independently', () => {
    const mgr = new AgentSessionManager();
    mgr.setCurrentLeaderId('s1', 'leader-1');
    mgr.setCurrentLeaderId('s2', 'leader-2');
    expect(mgr.getCurrentLeaderId('s1')).toBe('leader-1');
    expect(mgr.getCurrentLeaderId('s2')).toBe('leader-2');
    expect(mgr.listActiveLeaderSessions()).toHaveLength(2);
  });

  it('SessionManager clearCurrentLeaderId does not affect other sessions', () => {
    const mgr = new AgentSessionManager();
    mgr.setCurrentLeaderId('s1', 'l1');
    mgr.setCurrentLeaderId('s2', 'l2');
    mgr.clearCurrentLeaderId('s1');
    expect(mgr.getCurrentLeaderId('s1')).toBeNull();
    expect(mgr.getCurrentLeaderId('s2')).toBe('l2');
  });

  it('Factory + SessionManager compose for multi-session scenarios', () => {
    // 模拟两个独立 session 各自派发
    const mgr = new AgentSessionManager();

    const engineA = AgentEngineFactory.create('session-a');
    const engineB = AgentEngineFactory.create('session-b');

    mgr.setCurrentLeaderId('session-a', 'leader-a');
    mgr.setCurrentLeaderId('session-b', 'leader-b');

    expect(AgentEngineFactory.has('session-a')).toBe(true);
    expect(AgentEngineFactory.has('session-b')).toBe(true);
    expect(AgentEngineFactory.size()).toBe(3); // main + 2

    // 销毁一个 session 不影响另一个
    AgentEngineFactory.destroy('session-a');
    expect(AgentEngineFactory.has('session-a')).toBe(false);
    expect(AgentEngineFactory.has('session-b')).toBe(true);
    expect(mgr.getCurrentLeaderId('session-b')).toBe('leader-b');
  });

  it('MAIN_SESSION_ID constant is "__main__"', () => {
    expect(MAIN_SESSION_ID).toBe('__main__');
    expect(AgentEngineFactory.has(MAIN_SESSION_ID)).toBe(true);
  });
});
