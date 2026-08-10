/**
 * Session output tracking types — shared between backend RPC handler and the
 * frontend "session output" view (independent window action panel).
 *
 * Aggregates write operations performed during a chat session, extracted from
 * the persisted message timeline (ChatMessageMetadata.timeline). Lets users see
 * what an agent changed ("merged 3 items, created 2 notes") — the session-level
 * mirror of the D5 background-tasks overview.
 */

/** A single write-operation group, aggregated by tool name within a session. */
export interface WriteActionGroup {
  /** Tool id (e.g. "create-note", "update-item-field"). */
  toolName: string;
  /** Human-readable category for grouping in the UI (e.g. "note", "annotation"). */
  category: string;
  /** How many times this tool succeeded in the session. */
  count: number;
  /** Timestamp (ms) of the most recent successful call. */
  lastAt: number;
  /** Short sample of the most recent call's arguments, for a glanceable preview. */
  sample?: string;
}

/** Aggregated write-output summary for a single chat session. */
export interface SessionOutputSummary {
  /** Session id this summary covers (lets frontend discard stale results). */
  sessionId: string;
  /** Write-operation groups, sorted by lastAt descending (most recent first). */
  groups: WriteActionGroup[];
  /** Total successful write operations across all groups. */
  totalWrites: number;
  /** Count of notes created/appended/replaced (a high-value subset worth surfacing). */
  generatedNotes: number;
}
