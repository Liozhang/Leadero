/**
 * PipelinePersistence — MemoryStore-backed session / phase-state persistence
 *
 * Extracted from PipelineEngine to keep file under 1000 lines.
 * All MemoryStore access for pipeline sessions lives here.
 *
 * Functions are pure with respect to the engine: they take explicit
 * PipelineSession / RunState inputs and return Promises.
 */

import MemoryStore from "../memory/MemoryStore";
import type { PipelineSession, PipelinePhaseState, RunState } from "./types";
import { buildPhaseState } from "./PipelineStateBuilder";

/**
 * Save (upsert) a pipeline session with merged fields.
 *
 * Merge order: base defaults → existing session → explicit updates (updates win).
 */
export async function saveSession(
  sessionId: string,
  updates: Partial<PipelineSession>,
): Promise<void> {
  const existing = await getSession(sessionId);
  const merged: PipelineSession = {
    sessionId,
    // V3: updatedAt must come AFTER the spreads — placing it before
    // ...(existing||{}) let existing.updatedAt overwrite the fresh timestamp.
    ...(existing || {}),
    ...updates,
    updatedAt: updates.updatedAt ?? Date.now(),
  } as PipelineSession;
  await MemoryStore.create({
    id: `pipeline-${sessionId}`,
    soulId: "pipeline-sessions",
    tier: "facts",
    key: "session",
    content: JSON.stringify(merged),
    timestamp: Date.now(),
  });
}

/**
 * Save (upsert) phase-state checkpoint for a running pipeline.
 */
export async function savePhaseState(
  sessionId: string,
  state: RunState,
  phaseIndex: number,
  subIndex: number,
): Promise<void> {
  const phaseState = buildPhaseState(state, phaseIndex, subIndex);
  await MemoryStore.create({
    id: `pipeline-${sessionId}-state`,
    soulId: "pipeline-sessions",
    tier: "facts",
    key: "phase-state",
    content: JSON.stringify(phaseState),
    timestamp: Date.now(),
  });
}

/**
 * Load phase-state checkpoint. Returns null if missing or corrupt.
 */
export async function loadPhaseState(
  sessionId: string,
): Promise<PipelinePhaseState | null> {
  const entry = await MemoryStore.get(`pipeline-${sessionId}-state`);
  if (!entry) return null;
  try {
    return JSON.parse(entry.content) as PipelinePhaseState;
  } catch (e) {
    Zotero.debug("[Leadero] PipelinePersistence: " + e);
    return null;
  }
}

/**
 * Delete phase-state checkpoint.
 */
export async function deletePhaseState(sessionId: string): Promise<void> {
  await MemoryStore.delete(`pipeline-${sessionId}-state`);
}

/**
 * Save a lightweight tool-call-level snapshot (Layer 3 whitebox checkpoint).
 *
 * Unlike savePhaseState which persists the full RunState, this only stores
 * the actionLog tail + mutable flags needed to reconstruct the whitebox
 * timeline on resume. Smaller payload, lower I/O cost.
 */
export async function saveToolCallSnapshot(
  key: string,
  state: RunState,
): Promise<void> {
  const snapshot = {
    actionLog: state.actionLog.slice(-100),
    mutable: {
      _lastToolCallSnapshotCount: state.mutable._lastToolCallSnapshotCount,
      _lastActionLogLength: state.mutable._lastActionLogLength,
    },
    savedAt: Date.now(),
  };
  await MemoryStore.create({
    id: key,
    soulId: "pipeline-sessions",
    tier: "facts",
    key: "toolcall-snapshot",
    content: JSON.stringify(snapshot),
    timestamp: Date.now(),
  });
}

/**
 * Load a tool-call-level snapshot. Returns null if missing or corrupt.
 */
export async function loadToolCallSnapshot(
  key: string,
): Promise<{
  actionLog: any[];
  mutable: Record<string, any>;
  savedAt: number;
} | null> {
  const entry = await MemoryStore.get(key);
  if (!entry) return null;
  try {
    return JSON.parse(entry.content) as {
      actionLog: any[];
      mutable: Record<string, any>;
      savedAt: number;
    };
  } catch (e) {
    Zotero.debug("[Leadero] PipelinePersistence: " + e);
    return null;
  }
}

/**
 * Query all pipeline sessions (any status).
 */
export async function querySessions(): Promise<PipelineSession[]> {
  const entries = await MemoryStore.query({ soulId: "pipeline-sessions" });
  return entries
    .filter((e: any) => e.key === "session")
    .map((e: any) => {
      try {
        return JSON.parse(e.content) as PipelineSession;
      } catch (e) {
        Zotero.debug("[Leadero] PipelinePersistence: " + e);
        return null;
      }
    })
    .filter((s: PipelineSession | null): s is PipelineSession => s !== null);
}

/**
 * Get a single session by ID. Returns null if not found.
 */
export async function getSession(
  sessionId: string,
): Promise<PipelineSession | null> {
  const entry = await MemoryStore.get(`pipeline-${sessionId}`);
  if (!entry) return null;
  try {
    return JSON.parse(entry.content) as PipelineSession;
  } catch (e) {
    Zotero.debug("[Leadero] PipelinePersistence: " + e);
    return null;
  }
}

/**
 * Delete session + phase-state checkpoint together.
 *
 * (2026-08 audit fix): previously this also erased the Zotero collections
 * (main output + Evidence sub-collection) via eraseTx(). That destroys
 * user-visible library content — including any items the user manually filed
 * into those collections — and is irreversible. eraseTx() on a Zotero
 * collection removes the collection AND can cascade. Collection cleanup is now
 * OPT-IN (keepCollections defaults to true = collections preserved). Callers
 * that genuinely want to remove empty auto-created collections must pass
 * { keepCollections: false }.
 */
export async function deleteSession(
  sessionId: string,
  opts?: { keepCollections?: boolean },
): Promise<void> {
  const keepCollections = opts?.keepCollections ?? true;
  if (!keepCollections) {
    // Best-effort Zotero collection cleanup. Sub-collection first (it's a
    // child of the output collection), then the output collection itself.
    try {
      const session = await getSession(sessionId);
      if (session) {
        const ids = [session.subCollectionId, session.outputCollectionId];
        for (const id of ids) {
          if (typeof id !== "number") continue;
          const col = Zotero.Collections.get(id);
          if (col) await col.eraseTx();
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] PipelinePersistence: " + e);
      // Collection cleanup must not block session removal.
    }
  }

  await MemoryStore.deleteMany([
    `pipeline-${sessionId}`,
    `pipeline-${sessionId}-state`,
  ]);
}

/**
 * List all phase-state checkpoints for a session (for Time-Travel UI).
 * Returns an array of { phaseIndex, subIndex, savedAt, phaseOutputsKeys }
 * sorted by savedAt ascending.
 */
export async function listSessionCheckpoints(sessionId: string): Promise<Array<{
  phaseIndex: number;
  subIndex: number;
  savedAt: number;
  phaseOutputsKeys: string[];
}>> {
  const entries = await MemoryStore.query({ soulId: "pipeline-sessions" });
  const checkpoints: Array<{
    phaseIndex: number;
    subIndex: number;
    savedAt: number;
    phaseOutputsKeys: string[];
  }> = [];
  for (const e of entries) {
    if (e.id !== `pipeline-${sessionId}-state`) continue;
    try {
      const state = JSON.parse(e.content) as PipelinePhaseState;
      checkpoints.push({
        phaseIndex: state.currentPhaseIndex,
        subIndex: state.currentSubIndex,
        savedAt: e.timestamp || state.currentPhaseIndex,
        phaseOutputsKeys: Object.keys(state.phaseOutputs || {}),
      });
    } catch (e) {
      Zotero.debug("[Leadero] PipelinePersistence: " + e);
      // skip corrupt entries
    }
  }
  checkpoints.sort((a, b) => a.savedAt - b.savedAt);
  return checkpoints;
}

/**
 * Query all pipeline sessions, optionally filtered by pipelineType.
 */
export async function listSessions(pipelineType?: string): Promise<PipelineSession[]> {
  const sessions = await querySessions();
  if (pipelineType) {
    return sessions.filter((s) => s.pipelineType === pipelineType);
  }
  return sessions;
}

/**
 * List paused or executing sessions (resumable candidates), optionally filtered by pipelineType.
 */
export async function listPausedSessions(pipelineType?: string): Promise<PipelineSession[]> {
  const sessions = await querySessions();
  let filtered = sessions.filter(
    (s) => s.status === "paused" || s.status === "executing",
  );
  if (pipelineType) {
    filtered = filtered.filter((s) => s.pipelineType === pipelineType);
  }
  return filtered;
}

/**
 * Delete all sessions (optionally filtered by pipelineType).
 * Returns the number of sessions removed.
 */
export async function clearAllSessions(
  pipelineType?: string,
  opts?: { keepCollections?: boolean },
): Promise<number> {
  const sessions = await querySessions();
  const targets = pipelineType
    ? sessions.filter((s) => s.pipelineType === pipelineType)
    : sessions;
  let count = 0;
  for (const session of targets) {
    await deleteSession(session.sessionId, opts);
    count++;
  }
  return count;
}
