/**
 * AgentEngineFactory — 创建和管理多个 AgentEngine 实例。
 *
 * 替代原本的 `export default new AgentEngine()` 单例模式。
 * - 主会话（main session）通过 AgentEngineFactory.getMain() 获取
 * - 子 agent 通过 AgentEngineFactory.create(sessionId) 获取独立实例
 *
 * 不缓存 Provider 引用（Provider 通过 AIProviderRegistry 动态解析，
 * 符合 CLAUDE.md "单例不缓存 provider 引用" 原则）。
 */

import { AgentEngine } from './AgentEngine';

/** 主会话的 sessionId（不允许被 destroy） */
export const MAIN_SESSION_ID = '__main__';

class AgentEngineFactoryClass {
  private instances = new Map<string, AgentEngine>();
  private mainEngine: AgentEngine;

  constructor() {
    // 主 engine 在 factory 构造时创建，等价于原 default export 行为
    this.mainEngine = new AgentEngine();
    this.instances.set(MAIN_SESSION_ID, this.mainEngine);
  }

  /**
   * 获取主会话 engine（向后兼容 default export 的行为）。
   */
  getMain(): AgentEngine {
    return this.mainEngine;
  }

  /**
   * 创建或获取指定 session 的 engine 实例。
   * 同一 sessionId 多次调用返回同一实例。
   */
  create(sessionId: string): AgentEngine {
    if (!sessionId) {
      throw new Error('AgentEngineFactory.create requires non-empty sessionId');
    }
    let engine = this.instances.get(sessionId);
    if (!engine) {
      engine = new AgentEngine();
      this.instances.set(sessionId, engine);
    }
    return engine;
  }

  /** 检查 sessionId 是否有活跃实例 */
  has(sessionId: string): boolean {
    return this.instances.has(sessionId);
  }

  /** 获取已存在的实例（不创建） */
  get(sessionId: string): AgentEngine | undefined {
    return this.instances.get(sessionId);
  }

  /** 销毁指定 session 的 engine。
   * @throws 如果试图销毁 main engine
   */
  destroy(sessionId: string): void {
    if (sessionId === MAIN_SESSION_ID) {
      throw new Error('Cannot destroy main engine');
    }
    this.instances.delete(sessionId);
  }

  /** 列出所有活跃 sessionId（含 MAIN_SESSION_ID） */
  listSessionIds(): string[] {
    return Array.from(this.instances.keys());
  }

  /** 当前实例数（含 main） */
  size(): number {
    return this.instances.size;
  }

  /** 重置：销毁所有非 main 实例（测试用，生产代码不要调） */
  reset(): void {
    this.instances.clear();
    this.instances.set(MAIN_SESSION_ID, this.mainEngine);
  }
}

const agentEngineFactory = new AgentEngineFactoryClass();

export default agentEngineFactory;
export { agentEngineFactory as AgentEngineFactory };
