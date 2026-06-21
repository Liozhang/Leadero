/**
 * Page Monitor — Type definitions
 *
 * @module core/tracking/types
 */

export type TrackingFrequency = 'hourly' | 'daily' | 'weekly' | 'monthly';

export type TrackingStatus = 'idle' | 'checking' | 'changed' | 'error';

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
  /** Truncated snapshot of last observed content (max 2000 chars). */
  lastContent: string;
  /** Timestamp (ms) of last check, or 0 if never checked. */
  lastChecked: number;
  /** Number of detected changes since target creation. */
  changeCount: number;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ChangeEvent {
  id: string;
  trackId: string;
  detectedAt: number;
  /** AI-generated plain-language summary of what changed. */
  diffSummary: string;
  oldHash: string;
  newHash: string;
  /** Whether the user has acknowledged this event. */
  read: boolean;
}

export interface TrackingTargetCreate {
  url: string;
  name: string;
  selector?: string;
  frequency?: TrackingFrequency;
}

export type TrackingTargetPatch = Partial<
  Omit<TrackingTarget, 'id' | 'createdAt'>
>;
