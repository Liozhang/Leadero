/**
 * shortcutBridge — Mutable bridge between bridge layer and ShortcutManager singleton.
 *
 * Problem: hubPrefWriter.ts and HubWindowBridge.ts need to call ShortcutManager
 * methods, but importing ShortcutManager.ts creates circular dependencies through
 * the UI/Bridge layer. This module provides a simple registration API so
 * ShortcutManager.ts can publish its instance at init time, and bridge modules
 * can consume it without a static import.
 */

export interface ShortcutManagerAPI {
  updateKey(id: string, newKey: string): boolean;
  resetToDefault(id: string): boolean;
  resetAllToDefaults(): void;
  getAllShortcuts(): Array<{
    id: string;
    name: string;
    description?: string;
    category?: string;
    defaultKey: string;
    currentKey: string;
    enabled: boolean;
    customizable?: boolean;
  }>;
  registerDefaultShortcuts?(): void;
}

let shortcutManagerInstance: ShortcutManagerAPI | null = null;

/**
 * Called by ShortcutManager.ts after its singleton is constructed.
 */
export function registerShortcutManager(instance: ShortcutManagerAPI): void {
  shortcutManagerInstance = instance;
}

/**
 * Called by bridge modules (hubPrefWriter, HubWindowBridge) that need
 * to invoke ShortcutManager methods without importing the UI module.
 */
export function getShortcutManager(): ShortcutManagerAPI | null {
  return shortcutManagerInstance;
}
