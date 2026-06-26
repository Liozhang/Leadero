import { describe, it, expect, beforeEach, vi } from 'vitest';

// 测试 AgentEngineFactory 不实际拉起 AgentEngine 完整依赖链。
// 用 vi.mock 替换 AgentEngine 模块。
//
// vi.mock factory 会被提升到所有 import 之前执行，因此不能直接引用
// 模块顶层 `let` 变量（TDZ）。用 vi.hoisted 让计数器在提升阶段初始化，
// 同时暴露 reset 入口给 beforeEach。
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

import { AgentEngineFactory } from '../../src/core/agent/AgentEngineFactory';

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
    // size() 含 __main__（main 也是一等实例），故 1 main + 2 created = 3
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
    expect(() => AgentEngineFactory.destroy('__main__')).toThrow();
  });

  it('lists active sessions', () => {
    AgentEngineFactory.create('s1');
    AgentEngineFactory.create('s2');
    const ids = AgentEngineFactory.listSessionIds();
    expect(ids).toContain('s1');
    expect(ids).toContain('s2');
    expect(ids).toContain('__main__'); // main engine 总在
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
    expect(() => AgentEngineFactory.create('')).toThrow();
  });
});
