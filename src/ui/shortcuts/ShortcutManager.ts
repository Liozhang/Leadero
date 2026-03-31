/**
 * Shortcut Manager - Configurable keyboard shortcut system
 *
 * Manages global and context-specific keyboard shortcuts for Zotero-Claw.
 * Shortcuts can be customized via preferences and are persisted across sessions.
 */

// Declare global window for TypeScript
declare const window: Window & typeof globalThis;

// Declare Components for nsIXPCComponents
declare const Components: any;

import { log, logError } from "../../utils/logger";
import chatWindowManager from "../chat/ChatWindowManager";import { getPref, setPref, getPrefDynamic, setPrefDynamic } from "../../utils/prefs";

/**
 * Shortcut context type
 */
export type ShortcutContext = "global" | "chat" | "reader" | "library";

/**
 * Shortcut action type (sync or async)
 */
type ShortcutAction = () => void | Promise<void>;

/**
 * Shortcut configuration
 */
export interface ShortcutConfig {
  /** Unique shortcut ID */
  id: string;

  /** Display name */
  name: string;

  /** Description for help display */
  description: string;

  /** Default key combination (e.g., "control,shift,c") */
  defaultKey: string;

  /** Current key (if overridden by user) */
  key?: string;

  /** Action to execute */
  action: ShortcutAction;

  /** Context where this shortcut is active */
  context?: ShortcutContext;

  /** Whether this shortcut can be customized */
  customizable?: boolean;

  /** Category for grouping in help */
  category?: string;
}

/**
 * Registered shortcut
 */
interface RegisteredShortcut extends ShortcutConfig {
  /** Current key combination */
  currentKey: string;

  /** Whether currently enabled */
  enabled: boolean;
}

/**
 * Key combo parser result
 */
interface ParsedKeyCombo {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  key: string;
}

/**
 * Shortcut manager class
 */
class ShortcutManager {
  private shortcuts: Map<string, RegisteredShortcut> = new Map();
  private keyHandler: ((ev: KeyboardEvent) => void) | null = null;
  private initialized = false;

  /**
   * Initialize the shortcut manager
   */
  initialize(): void {
    if (this.initialized) return;

    // Load saved custom shortcuts from preferences
    this.loadCustomShortcuts();

    // Register global keyboard handler
    this.registerGlobalHandler();

    this.initialized = true;
    log("ShortcutManager initialized");
  }

  /**
   * Register a new shortcut
   */
  register(config: ShortcutConfig): void {
    const currentKey = this.getEffectiveKey(config.id, config.defaultKey, config.key);

    const shortcut: RegisteredShortcut = {
      ...config,
      currentKey,
      enabled: true,
      // Normalize undefined category to "Other"
      category: config.category || "Other",
    };

    this.shortcuts.set(config.id, shortcut);

    // Save to preferences if customizable
    if (config.customizable && currentKey !== config.defaultKey) {
      setPrefDynamic(`shortcuts.${config.id}`, currentKey);
    }

    log(`Registered shortcut: ${config.id} (${currentKey})`);
  }

  /**
   * Unregister a shortcut
   */
  unregister(id: string): void {
    if (this.shortcuts.delete(id)) {
      log(`Unregistered shortcut: ${id}`);
    }
  }

  /**
   * Trigger a shortcut by ID
   */
  async trigger(id: string): Promise<void> {
    const shortcut = this.shortcuts.get(id);
    if (!shortcut) {
      logError(`Shortcut not found: ${id}`);
      return;
    }

    if (!shortcut.enabled) {
      log(`Shortcut disabled: ${id}`);
      return;
    }

    try {
      await shortcut.action();
    } catch (e) {
      logError(`Error executing shortcut ${id}:`, e);
    }
  }

  /**
   * Update a shortcut's key combination
   */
  updateKey(id: string, newKey: string): boolean {
    const shortcut = this.shortcuts.get(id);
    if (!shortcut) {
      logError(`Cannot update key: shortcut not found (${id})`);
      return false;
    }

    if (!shortcut.customizable) {
      logError(`Cannot update key: shortcut is not customizable (${id})`);
      return false;
    }

    shortcut.currentKey = newKey;
    setPrefDynamic(`shortcuts.${id}`, newKey);
    log(`Updated shortcut key: ${id} -> ${newKey}`);
    return true;
  }

  /**
   * Enable/disable a shortcut
   */
  setEnabled(id: string, enabled: boolean): void {
    const shortcut = this.shortcuts.get(id);
    if (shortcut) {
      shortcut.enabled = enabled;
    }
  }

  /**
   * Get all registered shortcuts
   */
  getAllShortcuts(): RegisteredShortcut[] {
    return Array.from(this.shortcuts.values());
  }

  /**
   * Get shortcuts for a specific context
   */
  getShortcutsByContext(context: ShortcutContext): RegisteredShortcut[] {
    return this.getAllShortcuts().filter(
      (s) => s.context === context || s.context === undefined || s.context === "global"
    );
  }

  /**
   * Get a shortcut by ID
   */
  getShortcut(id: string): RegisteredShortcut | undefined {
    return this.shortcuts.get(id);
  }

  /**
   * Reset a shortcut to its default key
   */
  resetToDefault(id: string): boolean {
    const shortcut = this.shortcuts.get(id);
    if (!shortcut) return false;

    shortcut.currentKey = shortcut.defaultKey;
    setPrefDynamic(`shortcuts.${id}`, "");
    return true;
  }

  /**
   * Reset all shortcuts to defaults
   */
  resetAllToDefaults(): void {
    for (const shortcut of this.shortcuts.values()) {
      if (shortcut.customizable) {
        shortcut.currentKey = shortcut.defaultKey;
        setPrefDynamic(`shortcuts.${shortcut.id}`, "");
      }
    }
  }

  /**
   * Show keyboard shortcuts help dialog
   */
  showHelp(context?: ShortcutContext): void {
    const shortcuts = context
      ? this.getShortcutsByContext(context)
      : this.getAllShortcuts();

    // Group by category
    const grouped = new Map<string, RegisteredShortcut[]>();
    for (const shortcut of shortcuts) {
      const category = shortcut.category || "Other";
      if (!grouped.has(category)) {
        grouped.set(category, []);
      }
      grouped.get(category)!.push(shortcut);
    }

    // Build help text
    let helpText = "=== Zotero Claw Keyboard Shortcuts ===\n\n";

    for (const [category, items] of grouped) {
      helpText += `【${category}】\n`;
      for (const item of items) {
        if (item.enabled) {
          const key = this.formatKey(item.currentKey);
          helpText += `  ${key.padEnd(20)} - ${item.name}\n`;
        }
      }
      helpText += "\n";
    }

    // Show in prompt
    const ps = Components.classes["@mozilla.org/prompt-service;1"]
      .getService(Components.interfaces.nsIPromptService);
    ps.alert(null, "Claw Keyboard Shortcuts", helpText);
  }

  /**
   * Destroy the shortcut manager
   */
  destroy(): void {
    if (this.keyHandler) {
      // Remove event listeners from all windows
      for (const win of Zotero.getMainWindows()) {
        win.removeEventListener('keydown', this.keyHandler, true);
      }
      this.keyHandler = null;
    }
    this.shortcuts.clear();
    this.initialized = false;
    log("ShortcutManager destroyed");
  }

  // ==================== Private Methods ====================

  /**
   * Get effective key (custom or default)
   */
  private getEffectiveKey(id: string, defaultKey: string, customKey?: string): string {
    if (customKey) return customKey;

    // Check preferences for saved custom key
    const savedKey = getPrefDynamic(`shortcuts.${id}`) as string;
    if (savedKey) return savedKey;

    return defaultKey;
  }

  /**
   * Load custom shortcuts from preferences
   */
  private loadCustomShortcuts(): void {
    // This is handled when shortcuts are registered via getEffectiveKey
  }

  /**
   * Register global keyboard handler
   */
  private registerGlobalHandler(): void {
    // Create a key event handler
    this.keyHandler = (ev: KeyboardEvent) => {
      // Only handle keydown events
      if (ev.type !== 'keydown') return;

      // Build current key combo
      const currentKey = {
        ctrl: ev.ctrlKey,
        alt: ev.altKey,
        shift: ev.shiftKey,
        meta: ev.metaKey,
        key: ev.key.toLowerCase()
      };

      // Check each registered shortcut
      for (const shortcut of this.shortcuts.values()) {
        if (!shortcut.enabled) continue;

        // Check context match
        if (shortcut.context && shortcut.context !== "global") {
          if (!this.isContextActive(shortcut.context)) {
            continue;
          }
        }

        // Parse and check key match
        const targetKey = this.parseKeyCombo(shortcut.currentKey);
        if (this.keysMatch(currentKey, targetKey)) {
          ev.preventDefault();
          const result = shortcut.action();
          if (result && typeof result.catch === 'function') {
            result.catch((e: any) => logError(`Shortcut error: ${shortcut.id}`, e));
          }
          return;
        }
      }
    };

    // Add to all windows
    for (const win of Zotero.getMainWindows()) {
      win.addEventListener('keydown', this.keyHandler, true);
    }
  }

  /**
   * Parse key combo string (e.g., "control,shift,c")
   */
  private parseKeyCombo(combo: string): ParsedKeyCombo {
    const parts = combo.toLowerCase().split(',').map(s => s.trim());
    const result: ParsedKeyCombo = {
      ctrl: false,
      alt: false,
      shift: false,
      meta: false,
      key: ''
    };

    for (const part of parts) {
      switch (part) {
        case 'control':
        case 'ctrl':
          result.ctrl = true;
          break;
        case 'alt':
          result.alt = true;
          break;
        case 'shift':
          result.shift = true;
          break;
        case 'meta':
          result.meta = true;
          break;
        default:
          result.key = part;
      }
    }

    return result;
  }

  /**
   * Check if two key combos match
   */
  private keysMatch(a: ParsedKeyCombo, b: ParsedKeyCombo): boolean {
    return a.ctrl === b.ctrl &&
           a.alt === b.alt &&
           a.shift === b.shift &&
           a.meta === b.meta &&
           a.key === b.key;
  }

  /**
   * Check if a context is currently active
   */
  private isContextActive(context: ShortcutContext): boolean {
    switch (context) {
      case "global":
        return true;

      case "chat":
        // Check if chat window/panel is focused
        const activeWindow = (globalThis.window as any)?.document.activeElement;
        return (
          activeWindow?.closest?.("#zoteroclaw-chat") !== null ||
          activeWindow?.closest?.(".zoteroclaw-chat") !== null
        );

      case "reader":
        // Check if PDF reader is active
        return (Zotero as any).Reader?.getTab?.()?.selected === true;

      case "library":
        // Check if library view is active
        const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
        return zoteroPane !== null;

      default:
        return true;
    }
  }

  /**
   * Format key for display
   */
  private formatKey(keyCombo: string): string {
    return keyCombo
      .split(",")
      .map((k) => {
        const key = k.trim().toLowerCase();
        switch (key) {
          case "control":
          case "ctrl":
            return "Ctrl";
          case "meta":
            return "Cmd";
          case "shift":
            return "Shift";
          case "alt":
            return "Alt";
          default:
            return key.charAt(0).toUpperCase() + key.slice(1);
        }
      })
      .join(" + ");
  }
}

// Singleton instance
const shortcutManager = new ShortcutManager();

/**
 * Default shortcuts configuration
 */
export const defaultShortcuts: ShortcutConfig[] = [
  // Global shortcuts
  {
    id: "chat.open",
    name: "Open Chat Window",
    description: "Open or focus the Claw chat window",
    defaultKey: "control,shift,c",
    action: async () => {
      await chatWindowManager.openChat();
    },
    context: "global",
    customizable: true,
    category: "Chat",
  },
  {
    id: "chat.quickAsk",
    name: "Quick Ask",
    description: "Quickly ask Claw about selected item",
    defaultKey: "control,shift,a",
    action: async () => {
      const addon = (window as any).Zotero.ZoteroClaw;
      if (addon?.hooks?.onShortcuts) {
        await addon.hooks.onShortcuts("askClaw");
      }
    },
    context: "library",
    customizable: true,
    category: "Chat",
  },
  {
    id: "command.openMode",
    name: "Toggle Command Mode",
    description: "Open/close the command input panel",
    defaultKey: "control,shift,m",
    action: async () => {
      const addon = (window as any).Zotero.ZoteroClaw;
      if (addon?.hooks?.onShortcuts) {
        await addon.hooks.onShortcuts("commandMode");
      }
    },
    context: "global",
    customizable: true,
    category: "Command",
  },

  // Chat-specific shortcuts
  {
    id: "chat.newSession",
    name: "New Chat Session",
    description: "Create a new chat session",
    defaultKey: "control,n",
    action: async () => {
      await chatWindowManager.openChat({ newSession: true } as any);
    },
    context: "chat",
    customizable: true,
    category: "Chat",
  },
  {
    id: "chat.search",
    name: "Search Chat History",
    description: "Search through chat history",
    defaultKey: "control,k",
    action: async () => {
      const chat = chatWindowManager.getActiveChat();
      if (chat) {
        const searchInput = (chat as any).searchInput as HTMLInputElement | null;
        if (searchInput) {
          searchInput.focus();
        }
      } else {
        await chatWindowManager.openChat();
      }
    },
    context: "chat",
    customizable: true,
    category: "Chat",
  },
  {
    id: "chat.clear",
    name: "Clear Current Chat",
    description: "Clear messages in current session",
    defaultKey: "control,l",
    action: async () => {
      const chat = chatWindowManager.getActiveChat();
      if (chat) {
        await chat.clearMessages();
      }
    },
    context: "chat",
    customizable: true,
    category: "Chat",
  },
  {
    id: "chat.export",
    name: "Export Chat",
    description: "Export current chat session",
    defaultKey: "control,e",
    action: async () => {
      const chat = chatWindowManager.getActiveChat();
      if (chat) {
        const content = await chat.exportSession("markdown");
        const clipboard = (window as any).navigator?.clipboard;
        if (clipboard) {
          await clipboard.writeText(content);
          log("Chat exported to clipboard");
        }
      }
    },
    context: "chat",
    customizable: true,
    category: "Chat",
  },
  {
    id: "chat.toggleSidebar",
    name: "Toggle Sidebar",
    description: "Show/hide chat sidebar",
    defaultKey: "control,b",
    action: async () => {
      const chat = chatWindowManager.getActiveChat();
      if (chat) {
        chat.toggleSidebar();
      }
    },
    context: "chat",
    customizable: true,
    category: "Chat",
  },
  {
    id: "chat.focusInput",
    name: "Focus Input",
    description: "Focus the chat input field",
    defaultKey: "control,i",
    action: async () => {
      const chat = chatWindowManager.getActiveChat();
      if (chat) {
        const input = (chat as any).inputElement as HTMLTextAreaElement | null;
        if (input) {
          input.focus();
        }
      }
    },
    context: "chat",
    customizable: true,
    category: "Chat",
  },

  // Soul shortcuts
  {
    id: "soul.switch",
    name: "Switch Soul",
    description: "Open soul switcher",
    defaultKey: "control,s",
    action: async () => {
      const chat = chatWindowManager.getActiveChat();
      if (chat) {
        const soulSelect = (chat as any).soulSelect as HTMLSelectElement | null;
        if (soulSelect) {
          soulSelect.focus();
        }
      }
    },
    context: "chat",
    customizable: true,
    category: "Soul",
  },

  // Library shortcuts
  {
    id: "item.summarize",
    name: "Summarize Item",
    description: "Summarize selected item",
    defaultKey: "control,shift,s",
    action: async () => {
      const addon = (window as any).Zotero.ZoteroClaw;
      if (addon?.hooks?.onShortcuts) {
        await addon.hooks.onShortcuts("summarize");
      }
    },
    context: "library",
    customizable: true,
    category: "Library",
  },
  {
    id: "item.generateNotes",
    name: "Generate Notes",
    description: "Generate notes for selected item",
    defaultKey: "control,shift,n",
    action: async () => {
      const addon = (window as any).Zotero.ZoteroClaw;
      if (addon?.hooks?.onShortcuts) {
        await addon.hooks.onShortcuts("generateNotes");
      }
    },
    context: "library",
    customizable: true,
    category: "Library",
  },
  {
    id: "item.findRelated",
    name: "Find Related Items",
    description: "Find items related to selection",
    defaultKey: "control,shift,r",
    action: async () => {
      const addon = (window as any).Zotero.ZoteroClaw;
      if (addon?.hooks?.onShortcuts) {
        await addon.hooks.onShortcuts("findRelated");
      }
    },
    context: "library",
    customizable: true,
    category: "Library",
  },

  // Help
  {
    id: "app.showHelp",
    name: "Show Shortcuts Help",
    description: "Show all keyboard shortcuts",
    defaultKey: "control,shift,/",
    action: async () => {
      shortcutManager.showHelp();
    },
    context: "global",
    customizable: false,
    category: "Help",
  },
];

/**
 * Register all default shortcuts
 */
export function registerDefaultShortcuts(): void {
  for (const config of defaultShortcuts) {
    shortcutManager.register(config);
  }
  log(`Registered ${defaultShortcuts.length} default shortcuts`);
}

export default shortcutManager;
