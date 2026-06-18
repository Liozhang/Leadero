/**
 * Undo Store - Tracks agent write operations for undo capability.
 *
 * Each write tool call automatically records an undo entry with a revert closure.
 * Entries are scoped per session and limited to MAX_DEPTH (10).
 */

export interface UndoEntry {
  toolCallId: string;
  toolName: string;
  description: string;
  timestamp: number;
  undoAction: () => Promise<void>;
}

const MAX_DEPTH = 10;

class UndoStore {
  private stacks: Map<string, UndoEntry[]> = new Map();

  push(sessionId: string, entry: UndoEntry): void {
    let stack = this.stacks.get(sessionId);
    if (!stack) {
      stack = [];
      this.stacks.set(sessionId, stack);
    }
    stack.push(entry);
    // Evict oldest entries when exceeding max depth
    while (stack.length > MAX_DEPTH) {
      stack.shift();
    }
  }

  pop(sessionId: string): UndoEntry | undefined {
    const stack = this.stacks.get(sessionId);
    if (!stack || stack.length === 0) return undefined;
    return stack.pop();
  }

  peek(sessionId: string): UndoEntry | undefined {
    const stack = this.stacks.get(sessionId);
    if (!stack || stack.length === 0) return undefined;
    return stack[stack.length - 1];
  }

  clear(sessionId: string): void {
    this.stacks.delete(sessionId);
  }

  getStack(sessionId: string): readonly UndoEntry[] {
    return this.stacks.get(sessionId) || [];
  }

  getDepth(sessionId: string): number {
    return this.stacks.get(sessionId)?.length ?? 0;
  }

  clearAll(): void {
    this.stacks.clear();
  }
}

export default new UndoStore();
