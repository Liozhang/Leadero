/**
 * safeRegister — register a host-facing hook (prefs, notifier, observers,
 * menus, columns) without letting a failure propagate and abort the whole
 * startup / window-load sequence.
 *
 * A single throwing register call should never block the rest of plugin
 * initialization (Requirement 2 — host fault tolerance). Each call is wrapped
 * so that, on failure, it logs clearly and (when applicable) marks the
 * corresponding service as failed on AppStateManager instead of rejecting.
 *
 * This is intentionally a standalone function (no class) so it can be imported
 * from both the startup path (servicesInit) and the per-window path
 * (windowLifecycle) without circular dependencies.
 */
import appStateManager from "../core/state/AppStateManager";

export async function safeRegister(
  name: string,
  fn: () => void | Promise<void>,
  options?: { critical?: boolean },
): Promise<void> {
  try {
    await fn();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    Zotero.debug(
      `[Leadero] register '${name}' failed: ${message}` +
        (e instanceof Error && e.stack ? `\n${e.stack}` : ""),
    );
    // Mark the service as failed so AppStateManager / the startup critical-path
    // check can surface the degradation rather than crashing silently. Critical
    // services propagate the failure status; non-critical ones are best-effort.
    if (options?.critical) {
      appStateManager.setServiceStatus(name, "failed");
    }
  }
}
