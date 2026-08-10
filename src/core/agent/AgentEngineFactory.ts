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

import { AgentEngine } from "./AgentEngine";

/** 主会话的 sessionId（不允许被 destroy） */
export const MAIN_SESSION_ID = "__main__";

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
      throw new Error("AgentEngineFactory.create requires non-empty sessionId");
    }
    let engine = this.instances.get(sessionId);
    if (!engine) {
      engine = new AgentEngine();
      this.instances.set(sessionId, engine);
    }
    return engine;
  }

  /** 获取已存在的实例（不创建） */
  get(sessionId: string): AgentEngine | undefined {
    return this.instances.get(sessionId);
  }

  /**
   * 取消指定 session 的执行（精确路由）。
   * 用于用户点 cancel 按钮、切 session 等单 session 场景。
   * @returns true 若找到实例并已取消；false 若该 session 无 engine 实例
   */
  cancelSession(sessionId: string): boolean {
    const engine = this.instances.get(sessionId);
    if (engine) {
      engine.cancelExecution();
      engine.clearAllPending();
      return true;
    }
    return false;
  }

  /**
   * 取消所有已知 session 实例的执行。
   * 用于窗口 unload/destroy 场景——所有执行都应停止。
   */
  cancelAll(): void {
    for (const engine of this.instances.values()) {
      engine.cancelExecution();
      engine.clearAllPending();
    }
  }

  /** 销毁指定 session 的 engine。
   * @throws 如果试图销毁 main engine
   */
  destroy(sessionId: string): void {
    if (sessionId === MAIN_SESSION_ID) {
      throw new Error("Cannot destroy main engine");
    }
    this.instances.delete(sessionId);
  }
}

const agentEngineFactory = new AgentEngineFactoryClass();

export default agentEngineFactory;
export { agentEngineFactory as AgentEngineFactory };
