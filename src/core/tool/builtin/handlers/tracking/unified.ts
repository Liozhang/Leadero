/**
 * Unified tracking tool handlers — Agent-First surface over trackableTypes.
 *
 * The same registry the Add dialog and the context menu use, exposed as agent
 * tools so "帮我追踪 XX" works in chat. Handlers return ToolResult
 * ({ success, data?, error? }) like every other tool group.
 *
 * @module core/tool/builtin/handlers/tracking/unified
 */

import {
  getTrackableType,
} from '../../../../tracking/registry/trackableTypes';
import type { TrackerCandidate } from '../../../../tracking/registry/resolvers/SourceResolver';
import { AUTO_TRACK_THRESHOLD } from '../../../../tracking/registry/resolvers/SourceResolver';

type ToolResult = { success: boolean; data?: any; error?: string };

async function resolveCandidate(
  type: string,
  identifier: string,
): Promise<TrackerCandidate | null> {
  const def = getTrackableType(type);
  if (!def) return null;

  if (def.inputMode === 'search') {
    if (!def.suggest) return null;
    const candidates = await def.suggest(identifier);
    if (!candidates.length) return null;
    const top = candidates[0];
    if (top.confidence < AUTO_TRACK_THRESHOLD) return null; // refuse to guess
    return top;
  }
  // url/query/form/none modes: the identifier IS the input.
  return {
    identifier,
    name: identifier,
    confidence: 1,
    source: 'custom',
  };
}

const unifiedTrackingHandlers = {
  async trackEntity(args: {
    type: string;
    identifier: string;
    name?: string;
    schedule?: 'hourly' | 'daily' | 'weekly' | 'monthly';
  }): Promise<ToolResult> {
    try {
      const def = getTrackableType(args.type);
      if (!def) {
        return { success: false, error: `Unknown tracker type: ${args.type}` };
      }
      const candidate = await resolveCandidate(args.type, (args.identifier ?? '').trim());
      if (!candidate && def.inputMode === 'search') {
        return {
          success: false,
          error: `Could not confidently resolve "${args.identifier}" as a ${args.type}; ask the user to add it manually via Hub → Following → Add Tracker`,
        };
      }
      const resolved = await def.resolveInput({
        name: args.name,
        identifier: (args.identifier ?? '').trim(),
        candidate: candidate ?? undefined,
        schedule: args.schedule,
      });
      const { default: entityStore } = await import('../../../../tracking/EntityStore');
      const { default: scheduler } = await import('../../../../tracking/TrackingScheduler');
      const entity = await entityStore.upsert({
        kind: def.kind,
        name: resolved.name,
        metadata: resolved.metadata,
        source: 'ai',
      });
      for (const strat of resolved.strategies) {
        await scheduler.track(entity.id, strat);
      }
      return {
        success: true,
        data: {
          entityId: entity.id,
          name: resolved.name,
          sources: resolved.strategies.map(s => s.source),
        },
      };
    } catch (e: any) {
      return { success: false, error: e?.message ?? String(e) };
    }
  },

  async listTrackers(): Promise<ToolResult> {
    try {
      const { default: entityStore } = await import('../../../../tracking/EntityStore');
      const items = await entityStore.listTrackable();
      return {
        success: true,
        data: {
          count: items.length,
          trackers: items.map(e => ({
            entityId: e.id,
            name: e.name,
            kind: e.kind,
            status: e.status,
            sources: (e.strategies ?? []).filter(s => s.enabled).map(s => s.source),
          })),
        },
      };
    } catch (e: any) {
      return { success: false, error: e?.message ?? String(e) };
    }
  },

  async untrackEntityTool(args: { entityId: number }): Promise<ToolResult> {
    try {
      const { default: entityStore } = await import('../../../../tracking/EntityStore');
      const id = Number(args.entityId);
      if (!id) return { success: false, error: 'entityId is required' };
      await entityStore.delete(id);
      return { success: true, data: { deleted: id } };
    } catch (e: any) {
      return { success: false, error: e?.message ?? String(e) };
    }
  },
};

export default unifiedTrackingHandlers;
