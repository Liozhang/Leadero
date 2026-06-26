/**
 * Tasks bridge integration — bridges TaskRegistry events to the React UI.
 *
 * TaskRegistry is the single source of truth for multi-agent task state. This
 * module subscribes to its observer events and forwards them to the React
 * frontend via the existing `progress` channel as `tasks_update` events.
 *
 * Why progress channel (not a new channel):
 *   - React's useProgressEvents already subscribes to the progress channel
 *     via bridge.on('progress', ...). Adding a new channel would require
 *     additional subscription plumbing on both iframe and legacy sides.
 *   - Unknown event types are silently ignored by useProgressEvents' switch
 *     (no default fallthrough that could error), so `tasks_update` is safe to
 *     emit even before the React side explicitly handles it.
 *
 * Why setTimeout around ctx.notify:
 *   - CLAUDE.md mandates setTimeout(0) wrapping for bridge notify paths to
 *     decouple from Gecko event dispatchers. Although TaskRegistry.emit is
 *     synchronous, wrapping notify preserves the invariant uniformly.
 */

import taskRegistry from '../../core/agent/TaskRegistry';
import type { TaskEvent } from '../../core/agent/TaskRegistry';
import type { BridgeContext } from './BridgeContext';

/**
 * Subscribe to TaskRegistry events and forward them to the React frontend
 * via the progress channel as `tasks_update` events.
 *
 * @returns Unsubscribe function that removes the TaskRegistry subscriber.
 *          Callers MUST invoke this on bridge destroy to avoid leaking
 *          subscribers (which would otherwise keep stale closures referencing
 *          a destroyed bridge's notify path).
 */
export function subscribeTaskRegistryToBridge(ctx: BridgeContext): () => void {
  const unsub = taskRegistry.subscribe((event: TaskEvent) => {
    // setTimeout(0) per CLAUDE.md bridge async handler invariant.
    setTimeout(() => {
      ctx.notify('progress', {
        type: 'tasks_update',
        event,
      });
    }, 0);
  });
  return unsub;
}
