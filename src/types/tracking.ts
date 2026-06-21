/**
 * Type definitions for Page Monitor (Tracking).
 *
 * Frontend types mirror the backend types in `src/core/tracking/types.ts`
 * (camelCase). Field names must stay in sync with the backend to avoid
 * runtime `undefined` rendering bugs in the React UI.
 *
 * @module types/tracking
 */

/** A tracked webpage. */
export interface TrackingTarget {
  id: string;
  url: string;
  name?: string | null;
  /** JSON blob: { frequency, cronSchedule, cronEnabled }. See FREQ_TO_CRON. */
  config?: string | null;
  status: 'active' | 'paused' | 'error' | 'checking';
  /** Hash of the last-seen content (for diff). */
  last_hash?: string | null;
  /** Count of change events recorded for this target. */
  change_count?: number;
  last_checked_at?: number | null;
  created_at?: number;
  updated_at?: number;
}

/**
 * A single change event detected for a target.
 * Mirrors `ChangeEvent` from `core/tracking/types.ts`.
 */
export interface TrackingEvent {
  id: string;
  /** ID of the target this event belongs to. */
  trackId: string;
  /** Timestamp (ms) when the change was detected. */
  detectedAt: number;
  /** AI-generated plain-language summary of what changed. */
  diffSummary: string;
  /** Content hash before the change. */
  oldHash: string;
  /** Content hash after the change. */
  newHash: string;
  /** Whether the user has acknowledged this event. */
  read: boolean;
}

/** Response shape for `tracking.getEvents`. */
export interface TrackingEventsResult {
  items: TrackingEvent[];
  total: number;
}
