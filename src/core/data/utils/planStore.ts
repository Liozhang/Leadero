/**
 * planStore — in-memory token → plan map with TTL.
 *
 * Avoids re-parsing/re-dryRun after user approves an import plan.
 * TTL 10 min covers typical approval turn-around.
 * MAX_ENTRIES 1000 prevents unbounded growth.
 *
 * Not persisted across restarts — acceptable worst case is re-plan.
 */

const DEFAULT_TTL_MS = 10 * 60 * 1000; // 10 min
const MAX_ENTRIES = 1000;
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;

interface StoredPlan {
  rows: Array<Record<string, unknown>>;
  plan: {
    insertCount: number;
    updateCount: number;
    noopCount: number;
    olderOverwrites: Array<{ existing: Record<string, unknown>; incoming: Record<string, unknown> }>;
  };
  expiresAt: number;
  createdAt: number;
  agentId?: string;
}

const store = new Map<string, StoredPlan>();
let cleanupTimer: any = null;

function ensureCleanupTimer(): void {
  if (cleanupTimer) return;
  cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [token, plan] of store) {
      if (plan.expiresAt < now) store.delete(token);
    }
  }, CLEANUP_INTERVAL_MS);
  // Allow process exit
  if (cleanupTimer.unref) cleanupTimer.unref();
}

function generateToken(): string {
  return 'plan_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
}

export function destroyCleanupTimer(): void {
  if (cleanupTimer) {
    clearInterval(cleanupTimer);
    cleanupTimer = null;
  }
}

export async function savePlan(
  payload: { rows: Array<Record<string, unknown>>; plan: StoredPlan['plan']; agentId?: string },
  ttlMs: number = DEFAULT_TTL_MS,
): Promise<string> {
  ensureCleanupTimer();
  const token = generateToken();
  store.set(token, {
    rows: payload.rows,
    plan: payload.plan,
    expiresAt: Date.now() + ttlMs,
    createdAt: Date.now(),
    agentId: payload.agentId,
  });
  // Evict oldest if over capacity
  if (store.size > MAX_ENTRIES) {
    const oldest = [...store.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt);
    for (let i = 0; i < store.size - MAX_ENTRIES; i++) {
      store.delete(oldest[i][0]);
    }
  }
  return token;
}

export async function getPlan(token: string): Promise<StoredPlan | null> {
  const entry = store.get(token);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    store.delete(token);
    return null;
  }
  return entry;
}

export async function deletePlan(token: string): Promise<void> {
  store.delete(token);
}

// Test-only helper
export function _resetForTest(): void {
  store.clear();
}
