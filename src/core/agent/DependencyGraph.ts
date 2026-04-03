/**
 * DependencyGraph - Directed Acyclic Graph for agent session dependencies
 *
 * 管理子代理间的依赖关系，支持：
 * - 添加节点和依赖边
 * - 检测循环依赖
 * - 拓扑排序
 * - 查询就绪节点（所有依赖已满足）
 */

import type { AgentSession } from "../../types/agentSession";

export class DependencyGraph {
  private nodes: Map<string, AgentSession> = new Map();
  private outgoing: Map<string, Set<string>> = new Map(); // nodeId → dependents (node 指向的节点)
  private incoming: Map<string, Set<string>> = new Map(); // nodeId → dependencies (指向 node 的节点)

  /**
   * 添加节点
   */
  addNode(session: AgentSession): void {
    if (this.nodes.has(session.id)) {
      throw new Error(`Node ${session.id} already exists in dependency graph`);
    }
    this.nodes.set(session.id, session);
    this.outgoing.set(session.id, new Set());
    this.incoming.set(session.id, new Set());
  }

  /**
   * 添加依赖边：from 依赖 to（from 必须在 to 之后执行）
   * from → to 表示 from 依赖 to
   */
  addDependency(fromId: string, toId: string): void {
    if (!this.nodes.has(fromId) || !this.nodes.has(toId)) {
      throw new Error(`Cannot add dependency: node not found`);
    }

    // from 依赖 to: from 的 incoming 添加 to，to 的 outgoing 添加 from
    this.incoming.get(fromId)!.add(toId);
    this.outgoing.get(toId)!.add(fromId);
  }

  /**
   * 移除节点
   */
  removeNode(id: string): void {
    if (!this.nodes.has(id)) return;

    // 移除所有关联的边
    const deps = this.incoming.get(id)!;
    const dependents = this.outgoing.get(id)!;

    for (const dep of deps) {
      this.outgoing.get(dep)!.delete(id);
    }
    for (const dep of dependents) {
      this.incoming.get(dep)!.delete(id);
    }

    this.nodes.delete(id);
    this.incoming.delete(id);
    this.outgoing.delete(id);
  }

  /**
   * 获取节点
   */
  getNode(id: string): AgentSession | undefined {
    return this.nodes.get(id);
  }

  /**
   * 获取所有节点
   */
  getAllNodes(): AgentSession[] {
    return Array.from(this.nodes.values());
  }

  /**
   * 获取所有依赖已满足的节点（可以执行）
   * 条件：incoming 集合中的所有节点状态均为 completed
   */
  getReadyNodes(completedIds: Set<string>): AgentSession[] {
    const ready: AgentSession[] = [];

    for (const [id, node] of this.nodes) {
      if (node.status !== "queued" && node.status !== "waiting") {
        continue;
      }

      const dependencies = this.incoming.get(id)!;
      let allMet = true;

      for (const depId of dependencies) {
        if (!completedIds.has(depId)) {
          allMet = false;
          break;
        }
      }

      if (allMet) {
        ready.push(node);
      }
    }

    return ready;
  }

  /**
   * 获取指定节点的依赖列表
   */
  getDependencies(id: string): AgentSession[] {
    const deps = this.incoming.get(id) || new Set();
    return Array.from(deps)
      .map((depId) => this.nodes.get(depId))
      .filter((s): s is AgentSession => s !== undefined);
  }

  /**
   * 获取指定节点的后继节点列表
   */
  getDependents(id: string): AgentSession[] {
    const outs = this.outgoing.get(id) || new Set();
    return Array.from(outs)
      .map((depId) => this.nodes.get(depId))
      .filter((s): s is AgentSession => s !== undefined);
  }

  /**
   * 拓扑排序（Kahn 算法）
   * 返回一个可以安全执行的节点顺序数组
   */
  topologicalSort(): AgentSession[] {
    const result: AgentSession[] = [];
    const temp = this.clone();

    // 计算每个节点的入度
    const inDegree = new Map<string, number>();
    for (const id of temp.nodes.keys()) {
      inDegree.set(id, temp.incoming.get(id)!.size);
    }

    // 队列：入度为 0 的节点
    const queue: string[] = [];
    for (const [id, degree] of inDegree) {
      if (degree === 0) {
        queue.push(id);
      }
    }

    while (queue.length > 0) {
      const currentId = queue.shift()!;
      const node = temp.nodes.get(currentId)!;
      result.push(node);

      // 移除该节点，更新后继节点的入度
      const dependents = temp.outgoing.get(currentId)!;
      temp.outgoing.set(currentId, new Set()); // 清空

      for (const dependentId of dependents) {
        const currentDegree = inDegree.get(dependentId)! - 1;
        inDegree.set(dependentId, currentDegree);

        if (currentDegree === 0) {
          queue.push(dependentId);
        }
      }
    }

    // 检测环
    if (result.length !== temp.nodes.size) {
      throw new Error("Circular dependency detected in agent sessions");
    }

    return result;
  }

  /**
   * 检测是否存在环
   * 使用 DFS + 三色标记法
   */
  hasCycle(): boolean {
    const visited = new Set<string>();
    const recursionStack = new Set<string>();

    const visit = (id: string): boolean => {
      if (recursionStack.has(id)) {
        return true; // 发现环
      }
      if (visited.has(id)) {
        return false;
      }

      visited.add(id);
      recursionStack.add(id);

      const dependents = this.outgoing.get(id) || new Set();
      for (const dep of dependents) {
        if (visit(dep)) {
          return true;
        }
      }

      recursionStack.delete(id);
      return false;
    };

    for (const id of this.nodes.keys()) {
      if (!visited.has(id)) {
        if (visit(id)) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * 获取指定节点的所有前置依赖（递归）
   */
  getAllDependencies(id: string): Set<string> {
    const allDeps = new Set<string>();
    const toVisit = [id];
    const visited = new Set<string>();

    while (toVisit.length > 0) {
      const current = toVisit.pop()!;
      if (visited.has(current)) continue;
      visited.add(current);

      const deps = this.incoming.get(current) || new Set();
      for (const dep of deps) {
        allDeps.add(dep);
        toVisit.push(dep);
      }
    }

    allDeps.delete(id); // 移除自身
    return allDeps;
  }

  /**
   * 获取指定节点的所有后继节点（递归）
   */
  getAllDependents(id: string): Set<string> {
    const allDependents = new Set<string>();
    const toVisit = [id];
    const visited = new Set<string>();

    while (toVisit.length > 0) {
      const current = toVisit.pop()!;
      if (visited.has(current)) continue;
      visited.add(current);

      const outs = this.outgoing.get(current) || new Set();
      for (const out of outs) {
        allDependents.add(out);
        toVisit.push(out);
      }
    }

    allDependents.delete(id);
    return allDependents;
  }

  /**
   * 克隆图
   */
  private clone(): DependencyGraph {
    const copy = new DependencyGraph();
    for (const [id, node] of this.nodes) {
      copy.nodes.set(id, { ...node });
      copy.outgoing.set(id, new Set(this.outgoing.get(id)));
      copy.incoming.set(id, new Set(this.incoming.get(id)));
    }
    return copy;
  }

  /**
   * 清空
   */
  clear(): void {
    this.nodes.clear();
    this.outgoing.clear();
    this.incoming.clear();
  }

  /**
   * 获取节点数量
   */
  get size(): number {
    return this.nodes.size;
  }

  /**
   * 调试：打印图结构
   */
  debugPrint(): void {
    console.log("=== Dependency Graph ===");
    for (const [id, node] of this.nodes) {
      const deps = Array.from(this.incoming.get(id) || []);
      const outs = Array.from(this.outgoing.get(id) || []);
      console.log(`  ${node.name} (${id}):`);
      console.log(`    depends on: [${deps.join(", ")}]`);
      console.log(`    dependents: [${outs.join(", ")}]`);
    }
    console.log("=========================");
  }
}
