/**
 * Hub Bridge — Compatibility layer for Research Hub unified window.
 *
 * Provides bridge aliases so existing sub-components (DomainDetail, ActiveResearchView,
 * etc.) can be used in the unified Hub window with minimal changes.
 *
 * Usage in sub-components (1-line import change):
 *   // Old: import { discRequest } from '../../utils/discoveryBridge';
 *   // New: import { hubProjectRequest as discRequest } from '../../utils/hubBridge';
 */

/** Core request — delegates to PostMessageBridge */
async function hubRequest<T = any>(
  method: string, params?: any, timeout?: number,
): Promise<T> {
  const bridge = (window as any).__bridge;
  if (!bridge) throw new Error('Hub bridge not initialized');
  return bridge.request(method, params, timeout);
}

/**
 * Project-facing request alias.
 * Maps `discovery.xxx` → `hub.projectXxx` for DomainDetail compatibility.
 */
export function hubProjectRequest<T = any>(
  method: string, params?: any, timeout?: number,
): Promise<T> {
  const mapped = method.replace(/^discovery\./, 'hub.project');
  return hubRequest<T>(mapped, params, timeout);
}

/**
 * Task-facing request alias.
 * Maps `research.xxx` → `hub.taskXxx` for ActiveResearchView compatibility.
 */
export function hubTaskRequest<T = any>(
  method: string, params?: any, timeout?: number,
): Promise<T> {
  const mapped = method.replace(/^research\./, 'hub.task');
  return hubRequest<T>(mapped, params, timeout);
}

/** Fire-and-forget notification (non-throwing) */
export function hubNotify(method: string, params?: any): void {
  hubRequest(method, params).catch(() => {});
}

export { hubRequest };
