/**
 * Type definitions for Item Tracker (Tracking).
 *
 * Frontend types mirror the backend types in `src/core/tracking/types.ts`.
 * Field names must stay in sync with the backend to avoid runtime
 * `undefined` rendering bugs in the React UI.
 *
 * @module types/tracking
 */

import type {
  TrackingFrequency,
  MonitoringMode,
  ChangeType,
} from '../core/tracking/types';

/** A tracked Zotero Item. Mirrors backend `TrackedItem`. */
export interface TrackedItem {
  itemId: number;
  schedule: string;
  frequency: TrackingFrequency;
  lastHash: string;
  lastContent: string;
  lastSeenUrl: string;
  lastChecked: number;
  changeCount: number;
  monitoringMode: MonitoringMode;
  createdAt: number;
  updatedAt: number;
}

/** A field-level change detected by TranslatorBackend. */
export interface FieldChange {
  field: string;
  from: string;
  to: string;
}

/** A change event for a tracked Item. Mirrors backend `ItemChangeEvent`. */
export interface ItemChangeEvent {
  id: string;
  itemId: number;
  detectedAt: number;
  changeType: ChangeType;
  oldHash: string;
  newHash: string;
  fieldChanges?: FieldChange[];
  releaseTags?: string[];
  read: boolean;
}

/** Response shape for `tracking.listItemChanges`. */
export interface ListItemChangesResult {
  items: ItemChangeEvent[];
  total: number;
}
