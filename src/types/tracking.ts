/**
 * Type definitions for Page Monitor (Tracking).
 *
 * Frontend types mirror the backend types in `src/core/tracking/types.ts`
 * (camelCase). Field names must stay in sync with the backend to avoid
 * runtime `undefined` rendering bugs in the React UI.
 *
 * @module types/tracking
 */

import type { TrackingFrequency } from '../core/tracking/types';

/** A tracked webpage. Mirrors backend `TrackingTarget`. */
export interface TrackingTarget {
  id: string;
  url: string;
  name: string;
  /** Optional CSS selector for targeted content comparison (whole page if omitted). */
  selector?: string;
  /** Cron expression (5-field) controlling the registered CronJob. */
  schedule: string;
  /** Human-readable frequency hint for UI grouping. */
  frequency: TrackingFrequency;
  /** md5 hash of last observed content (empty until first successful check). */
  lastHash: string;
  /** Timestamp (ms) of last check, or 0 if never checked. */
  lastChecked: number;
  /** Number of detected changes since target creation. */
  changeCount: number;
  /** Whether the target is active (true) or paused (false). */
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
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
