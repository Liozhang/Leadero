/**
 * trackingBridge — Bridge communication for Page Monitor Dashboard.
 *
 * @module react/utils/trackingBridge
 */

import { bridgeRequest, bridgeNotify } from './bridge';

export { bridgeRequest as trackRequest, bridgeNotify as trackNotify };

// ── Unified tracking (phase 1-3) client functions ──────────────────
// These call the unifiedTracking.* RPCs over the Hub bridge. The legacy
// trackRequest('tracking.*') calls above remain for the old item-based tracker;
// new UI components should use these to read the unified entity/event model.

/** A unified tracked entity (leadero_entities row). */
export interface UnifiedEntity {
  id: number;
  kind: string;
  name: string;
  aliases?: string[];
  description?: string;
  metadata?: Record<string, any>;
  strategies?: any[];
  status: string;
  lastActiveAt?: number;
  source: string;
}

/** A unified tracking event (leadero_tracking_events row). */
export interface UnifiedEvent {
  id: string;
  entityId: number;
  strategyIdx: number;
  changeType: string;
  summary: string;
  detail?: any;
  detectedAt: number;
  importance: string;
  read: boolean;
  digested: boolean;
}

export interface UnifiedRollupGroup {
  entityId: number;
  count: number;
  preview: string;
  latestAt: number;
}

/** Picker candidate returned by unifiedTracking.suggestTrackers. */
export interface TrackerCandidate {
  identifier: string;
  name: string;
  subtitle?: string;
  confidence: number;
  source: string;
  meta?: Record<string, any>;
}

export const unifiedTrack = {
  /** Declarative meta of all trackable types (drives the Add dialog pills). */
  getTrackableTypes: () =>
    bridgeRequest<{
      types: {
        type: string;
        kind: string;
        labelKey: string;
        descKey: string;
        inputMode: 'search' | 'url' | 'query' | 'form' | 'none';
        defaultSchedule: 'hourly' | 'daily' | 'weekly' | 'monthly';
      }[];
    }>('unifiedTracking.getTrackableTypes', undefined, 8000),

  /** Search candidates for a type (search-mode types only). */
  suggestTrackers: (type: string, query: string) =>
    bridgeRequest<{ candidates: TrackerCandidate[] }>(
      'unifiedTracking.suggestTrackers',
      { type, query },
      15000,
    ),

  /** Generic add entry (registry-driven; validates + seeds baseline). */
  addTracker: (payload: {
    type: string;
    name?: string;
    identifier?: string;
    candidate?: TrackerCandidate;
    selector?: string;
    detector?: 'content_hash' | 'llm';
    detectorPrompt?: string;
    schedule?: 'hourly' | 'daily' | 'weekly' | 'monthly';
  }) =>
    bridgeRequest<{ entityId: number; added: number }>(
      'unifiedTracking.addTracker',
      payload,
      20000,
    ),

  /** Pause / resume a tracker entity. */
  setEntityStatus: (entityId: number, status: 'active' | 'paused') =>
    bridgeRequest('unifiedTracking.setEntityStatus', { entityId, status }, 8000),

  /** Hard-delete a tracker entity (cascades its events). */
  deleteTracker: (entityId: number) =>
    bridgeRequest('unifiedTracking.deleteTracker', { entityId }, 8000),

  /** List all trackable unified entities (those with ≥1 enabled strategy). */
  getEntities: () => bridgeRequest<{ items: UnifiedEntity[] }>('unifiedTracking.getEntities', undefined, 8000),

  /** Events for one entity, or all unread if no entityId. */
  getEvents: (entityId?: number, limit = 50, offset?: number) =>
    bridgeRequest<{ items: UnifiedEvent[] }>('unifiedTracking.getEvents', { entityId, limit, offset }, 8000),

  /** Unread event count (for badges). */
  unreadCount: () => bridgeRequest<{ count: number }>('unifiedTracking.unreadCount', undefined, 5000),

  /** Mark an event (or all for an entity) as read. */
  markRead: (eventId?: string, entityId?: number) =>
    bridgeRequest('unifiedTracking.markRead', { eventId, entityId }, 5000),

  /** Grouped unread events (one summary per entity) for compact notifications. */
  rollup: () => bridgeRequest<{ groups: UnifiedRollupGroup[] }>('unifiedTracking.rollup', undefined, 8000),

  /** Manually trigger a check for one entity (fire-and-forget; completes via notify). */
  checkNow: (entityId: number) => bridgeRequest('unifiedTracking.checkNow', { entityId }, 5000),

  /** Attach a tracking strategy to an entity. */
  trackEntity: (entityId: number, strategy: any) =>
    bridgeRequest('unifiedTracking.trackEntity', { entityId, strategy }, 5000),

  /** Remove a strategy from an entity. */
  untrackEntity: (entityId: number, strategyId: string) =>
    bridgeRequest('unifiedTracking.untrackEntity', { entityId, strategyId }, 5000),
};

