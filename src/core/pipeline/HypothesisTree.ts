/**
 * HypothesisTree — tracks research hypothesis branches for academic pipeline.
 *
 * Basic version (P2-#8): fork + abandon + getActivePath + snapshot.
 * No merge — branches are linear sub-pipelines that can be activated/abandoned.
 *
 * Integration:
 *   - Stored in RunState.mutable._hypothesisTree at runtime.
 *   - Serialized to RunState.mutable._hypothesisTreeSerialized on checkpoint
 *     (HypothesisTree instances are not JSON-serializable on their own).
 *   - Restored in preset.onResume via deserialize().
 *
 * Design constraints (per task spec):
 *   - Basic version only: no merge, no runPhases loop modification.
 *   - Fork creates a new node but does NOT change the linear execution flow.
 *   - Tree size capped at MAX_TREE_SIZE = 20 to prevent unbounded growth.
 *   - Phase outputs truncated to MAX_PHASE_OUTPUT_LENGTH = 500 chars per phase
 *     to control serialization size on fork.
 */

export type HypothesisStatus = 'active' | 'abandoned' | 'completed';

export interface HypothesisNode {
  /** Unique ID (e.g. "root", "fork-1", "fork-2") */
  id: string;
  /** Parent node ID (null for root) */
  parentId: string | null;
  /** The hypothesis being tested (short text) */
  hypothesis: string;
  /** Current status */
  status: HypothesisStatus;
  /** Evidence IDs that support/contradict this hypothesis */
  evidenceIds: number[];
  /** Snapshot of phase outputs at fork point (truncated for size) */
  phaseSnapshot?: {
    phaseOutputs: Record<string, string>;
    subTaskOutputs: Record<string, Record<number, string>>;
    learningsCount: number;
    evidenceCount: number;
    timestamp: number;
  };
  /** Confidence score 0-1 */
  confidence: number;
  /** Phase at which this node was created (for debugging) */
  createdAtPhase: string;
  /** Creation timestamp */
  createdAt: number;
  /** Child node IDs */
  children: string[];
}

export interface HypothesisTreeState {
  nodes: HypothesisNode[];
  rootId: string;
  activeNodeId: string;
  nextForkId: number;
}

const MAX_PHASE_OUTPUT_LENGTH = 500;
const MAX_TREE_SIZE = 20;

export class HypothesisTree {
  private state: HypothesisTreeState;

  constructor() {
    this.state = {
      nodes: [],
      rootId: '',
      activeNodeId: '',
      nextForkId: 1,
    };
  }

  /**
   * Initialize the tree with a root hypothesis.
   * Called at pipeline start (e.g. in afterInit or exploration onPhaseComplete).
   * Safe to call multiple times: re-init only when tree is empty.
   */
  initialize(rootHypothesis: string, phaseId: string): void {
    if (this.state.nodes.length > 0) return;
    const root: HypothesisNode = {
      id: 'root',
      parentId: null,
      hypothesis: rootHypothesis,
      status: 'active',
      evidenceIds: [],
      confidence: 0.5,
      createdAtPhase: phaseId,
      createdAt: Date.now(),
      children: [],
    };
    this.state = {
      nodes: [root],
      rootId: 'root',
      activeNodeId: 'root',
      nextForkId: 1,
    };
  }

  /**
   * Fork from the current active node to explore a new hypothesis.
   * The parent remains 'active' (not completed); the new node becomes active.
   *
   * @returns The new node ID, or null if tree is full / no active node / parent missing.
   */
  fork(
    hypothesis: string,
    phaseId: string,
    snapshot?: HypothesisNode['phaseSnapshot'],
  ): string | null {
    if (this.state.nodes.length >= MAX_TREE_SIZE) return null;
    if (!this.state.activeNodeId) return null;

    const parent = this.getNode(this.state.activeNodeId);
    if (!parent) return null;

    const newNodeId = `fork-${this.state.nextForkId++}`;
    const newNode: HypothesisNode = {
      id: newNodeId,
      parentId: parent.id,
      hypothesis,
      status: 'active',
      evidenceIds: [],
      phaseSnapshot: snapshot,
      confidence: 0.3,
      createdAtPhase: phaseId,
      createdAt: Date.now(),
      children: [],
    };

    parent.children.push(newNodeId);
    this.state.nodes.push(newNode);
    this.state.activeNodeId = newNodeId;
    return newNodeId;
  }

  /** Abandon the current active node and return to its parent. */
  abandon(): boolean {
    const current = this.getActiveNode();
    if (!current || current.id === this.state.rootId) return false;

    current.status = 'abandoned';
    if (current.parentId) {
      this.state.activeNodeId = current.parentId;
    }
    return true;
  }

  /** Mark the current active node as completed (stays active in path semantics). */
  complete(): boolean {
    const current = this.getActiveNode();
    if (!current) return false;
    current.status = 'completed';
    return true;
  }

  /** Get the currently active node. */
  getActiveNode(): HypothesisNode | null {
    return this.getNode(this.state.activeNodeId);
  }

  /**
   * Get the full active path from root to active node (inclusive).
   * Returns [] when tree is uninitialized.
   * Cycle-safe via visited set (defensive against corrupted state).
   */
  getActivePath(): HypothesisNode[] {
    const path: HypothesisNode[] = [];
    if (!this.state.activeNodeId) return path;
    let nodeId = this.state.activeNodeId;
    const visited = new Set<string>();

    while (nodeId && !visited.has(nodeId)) {
      visited.add(nodeId);
      const node = this.getNode(nodeId);
      if (!node) break;
      path.unshift(node);
      nodeId = node.parentId || '';
    }
    return path;
  }

  /** Add an evidence ID to the current active node. No-op if already present. */
  addEvidence(evidenceId: number): void {
    const current = this.getActiveNode();
    if (current && !current.evidenceIds.includes(evidenceId)) {
      current.evidenceIds.push(evidenceId);
    }
  }

  /** Set confidence for the current active node (clamped to 0-1). */
  setConfidence(confidence: number): void {
    const current = this.getActiveNode();
    if (current) {
      current.confidence = Math.min(1, Math.max(0, confidence));
    }
  }

  /** Whether the tree has been initialized with a root. */
  isInitialized(): boolean {
    return this.state.nodes.length > 0 && !!this.state.rootId;
  }

  /** Total node count (root + forks). */
  size(): number {
    return this.state.nodes.length;
  }

  /** Serialize for checkpoint persistence. */
  serialize(): string {
    return JSON.stringify(this.state);
  }

  /** Restore from checkpoint data. Returns true on success. */
  deserialize(data: string): boolean {
    try {
      const parsed = JSON.parse(data) as HypothesisTreeState;
      if (!parsed || !Array.isArray(parsed.nodes) || !parsed.rootId) return false;
      this.state = parsed;
      return true;
    } catch {
      return false;
    }
  }

  /** Get a tree summary for logging/debugging. */
  getSummary(): string {
    const active = this.getActiveNode();
    const path = this.getActivePath();
    const forks = this.state.nodes.filter(n => n.id !== 'root');
    const abandoned = forks.filter(n => n.status === 'abandoned').length;
    const completed = forks.filter(n => n.status === 'completed').length;
    const activeHypothesis = active?.hypothesis?.slice(0, 50) || 'none';
    const pathStr = path.map(n => n.id).join(' -> ');

    return `HypothesisTree: ${this.state.nodes.length} nodes (root + ${forks.length} forks; ${abandoned} abandoned, ${completed} completed), active="${activeHypothesis}", path=[${pathStr}]`;
  }

  // ── Private ──

  private getNode(id: string): HypothesisNode | null {
    return this.state.nodes.find(n => n.id === id) || null;
  }
}

/**
 * Create a truncated pipeline snapshot for fork point.
 * Captures phase outputs (truncated) and basic counts.
 *
 * Pure function — does not mutate input state.
 */
export function createSnapshot(state: {
  phaseOutputs: Record<string, any>;
  subTaskOutputs: Record<string, Record<number, string>>;
  mutable: Record<string, any>;
}): HypothesisNode['phaseSnapshot'] {
  const truncatedPhaseOutputs: Record<string, string> = {};
  for (const [phaseId, output] of Object.entries(state.phaseOutputs)) {
    const text = typeof output === 'string' ? output : JSON.stringify(output);
    truncatedPhaseOutputs[phaseId] = text.slice(0, MAX_PHASE_OUTPUT_LENGTH);
  }

  const truncatedSubTaskOutputs: Record<string, Record<number, string>> = {};
  for (const [phaseId, tasks] of Object.entries(state.subTaskOutputs)) {
    truncatedSubTaskOutputs[phaseId] = {};
    for (const [idx, output] of Object.entries(tasks)) {
      truncatedSubTaskOutputs[phaseId][Number(idx)] = String(output).slice(0, MAX_PHASE_OUTPUT_LENGTH);
    }
  }

  const learnings = state.mutable.learnings;
  const learningsCount = Array.isArray(learnings) ? learnings.length : 0;

  const adapter = state.mutable._evidence as any;
  let evidenceCount = 0;
  try {
    const entries = adapter?.getEntries?.();
    if (Array.isArray(entries)) evidenceCount = entries.length;
  } catch { /* leave at 0 */ }

  return {
    phaseOutputs: truncatedPhaseOutputs,
    subTaskOutputs: truncatedSubTaskOutputs,
    learningsCount,
    evidenceCount,
    timestamp: Date.now(),
  };
}
