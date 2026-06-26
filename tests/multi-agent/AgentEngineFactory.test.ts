import { describe, it, expect, beforeEach, vi } from 'vitest';

// 测试 AgentEngineFactory 不实际拉起 AgentEngine 完整依赖链。
// 用 vi.mock 替换 AgentEngine 模块。
//
// vi.hoisted 是防御性写法（vitest 通用文档建议），本项目环境实测非必需，
// 但保留以兼容未来 vitest 版本提升行为变化。
const counter = vi.hoisted(() => {
  return { value: 0 };
});

vi.mock('../../src/core/agent/AgentEngine', () => {
  return {
    AgentEngine: class MockAgentEngine {
      readonly id: number;
      constructor() {
        this.id = ++counter.value;
      }
    },
  };
});

import { AgentEngineFactory, MAIN_SESSION_ID } from '../../src/core/agent/AgentEngineFactory';

describe('AgentEngineFactory', () => {
  beforeEach(() => {
    AgentEngineFactory.reset();
    counter.value = 0;
  });

  it('creates independent engine instances', () => {
    const a = AgentEngineFactory.create('session-a');
    const b = AgentEngineFactory.create('session-b');
    expect(a).not.toBe(b);
    expect((a as any).id).not.toBe((b as any).id);
    // size() 含 main（main 也是一等实例），故 1 main + 2 created = 3
    expect(AgentEngineFactory.size()).toBe(3);
  });

  it('returns same instance for same sessionId', () => {
    const a = AgentEngineFactory.create('session-x');
    const b = AgentEngineFactory.create('session-x');
    expect(a).toBe(b);
  });

  it('destroys instance by sessionId', () => {
    AgentEngineFactory.create('session-d');
    expect(AgentEngineFactory.has('session-d')).toBe(true);
    AgentEngineFactory.destroy('session-d');
    expect(AgentEngineFactory.has('session-d')).toBe(false);
  });

  it('refuses to destroy main engine', () => {
    expect(() => AgentEngineFactory.destroy(MAIN_SESSION_ID)).toThrow(/Cannot destroy main/);
  });

  it('lists active sessions', () => {
    AgentEngineFactory.create('s1');
    AgentEngineFactory.create('s2');
    const ids = AgentEngineFactory.listSessionIds();
    expect(ids).toContain('s1');
    expect(ids).toContain('s2');
    expect(ids).toContain(MAIN_SESSION_ID); // main engine 总在
  });

  it('clears all instances but keeps main', () => {
    AgentEngineFactory.create('a');
    AgentEngineFactory.create('b');
    AgentEngineFactory.reset();
    expect(AgentEngineFactory.size()).toBe(1); // 只剩 main
    expect(AgentEngineFactory.has('a')).toBe(false);
    expect(AgentEngineFactory.has('b')).toBe(false);
  });

  it('getMain returns main engine', () => {
    const main = AgentEngineFactory.getMain();
    expect(main).toBeDefined();
    // 再次调用返回同一个
    expect(AgentEngineFactory.getMain()).toBe(main);
  });

  it('create throws on empty sessionId', () => {
    expect(() => AgentEngineFactory.create('')).toThrow(/non-empty sessionId/);
  });

  it('get returns undefined for non-existent session', () => {
    expect(AgentEngineFactory.get('never-created')).toBeUndefined();
  });

  it('get returns existing instance without creating', () => {
    const created = AgentEngineFactory.create('s1');
    const gotten = AgentEngineFactory.get('s1');
    expect(gotten).toBe(created);
    // 没有创建新实例
    expect(AgentEngineFactory.size()).toBe(2); // main + s1
  });
});
