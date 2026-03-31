/**
 * Legacy keyboard shortcut registration
 *
 * All shortcuts are now managed by ShortcutManager (src/ui/shortcuts/ShortcutManager.ts).
 * This file exists for backward compatibility with the import in hooks.ts.
 */

export function registerShortcuts() {
  // Shortcuts are registered by ShortcutManager via registerDefaultShortcuts()
  // This function is kept as a no-op for backward compatibility
}
