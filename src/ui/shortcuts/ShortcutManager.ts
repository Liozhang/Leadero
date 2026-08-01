/**
 * Shortcut Manager - Configurable keyboard shortcut system
 *
 * Manages global and context-specific keyboard shortcuts for Leadero.
 * Shortcuts can be customized via preferences and are persisted across sessions.
 */

// Declare global window for TypeScript
declare const window: Window & typeof globalThis;

// Declare Components for nsIXPCComponents
declare const Components: any;

import chatWindowManager from "../chat/ChatWindowManager";
import { getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import { registerShortcutManager } from "../../bridge/shortcutBridge";

function logError(...args: any[]) {
  Zotero.debug(`[Leadero Shortcut] ${args.map(String).join(" ")}`, 1);
}

type ShortcutContext = "global" | "chat" | "reader" | "library";

type ShortcutAction = () => void | Promise<void>;

export interface ShortcutConfig {
  id: string;  // Unique identifier

  name: string;

  /** Description for help display (optional) */
  description?: string;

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
  /** Unique identifier */
  id: string;

  /** Current key combination */
  currentKey: string;

  /** Whether currently enabled */
  enabled: boolean;
}

interface ParsedKeyCombo {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  key: string;
}

class ShortcutManager {
  private shortcuts: Map<string, RegisteredShortcut> = new Map();
  private keyHandler: ((ev: KeyboardEvent) => void) | null = null;
  private initialized = false;

  initialize(): void {
    if (this.initialized) return;

    // Load saved custom shortcuts from preferences
    this.loadCustomShortcuts();

    // Register global keyboard handler
    this.registerGlobalHandler();

    this.initialized = true;
  }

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

  }

  unregister(id: string): void {
    this.shortcuts.delete(id);
  }

  async trigger(id: string): Promise<void> {
    const shortcut = this.shortcuts.get(id);
    if (!shortcut) {
      return;
    }

    if (!shortcut.enabled) {
      return;
    }

    try {
      await shortcut.action();
    } catch (e) {
      Zotero.debug("[Leadero] Shortcut trigger error: " + e);
    }
  }

  updateKey(id: string, newKey: string): boolean {
    const shortcut = this.shortcuts.get(id);
    if (!shortcut) {
      return false;
    }

    if (!shortcut.customizable) {
      return false;
    }

    shortcut.currentKey = newKey;
    setPrefDynamic(`shortcuts.${id}`, newKey);
    return true;
  }

  setEnabled(id: string, enabled: boolean): void {
    const shortcut = this.shortcuts.get(id);
    if (shortcut) {
      shortcut.enabled = enabled;
    }
  }

  getAllShortcuts(): RegisteredShortcut[] {
    return Array.from(this.shortcuts.values());
  }

  getShortcutsByContext(context: ShortcutContext): RegisteredShortcut[] {
    return this.getAllShortcuts().filter(
      (s) => s.context === context || s.context === undefined || s.context === "global"
    );
  }

  getShortcut(id: string): RegisteredShortcut | undefined {
    return this.shortcuts.get(id);
  }

  resetToDefault(id: string): boolean {
    const shortcut = this.shortcuts.get(id);
    if (!shortcut) return false;

    shortcut.currentKey = shortcut.defaultKey;
    setPrefDynamic(`shortcuts.${id}`, "");
    return true;
  }

  resetAllToDefaults(): void {
    for (const shortcut of this.shortcuts.values()) {
      if (shortcut.customizable) {
        shortcut.currentKey = shortcut.defaultKey;
        setPrefDynamic(`shortcuts.${shortcut.id}`, "");
      }
    }
  }

  showHelp(context?: ShortcutContext): void {
    const shortcuts = context
      ? this.getShortcutsByContext(context)
      : this.getAllShortcuts();

    const grouped = new Map<string, RegisteredShortcut[]>();
    for (const shortcut of shortcuts) {
      const category = shortcut.category || "Other";
      if (!grouped.has(category)) {
        grouped.set(category, []);
      }
      grouped.get(category)!.push(shortcut);
    }

    let helpText = "=== Leadero Keyboard Shortcuts ===\n\n";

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

    const ps = Components.classes["@mozilla.org/prompt-service;1"]
      .getService(Components.interfaces.nsIPromptService);
    ps.alert(null, "Leadero Keyboard Shortcuts", helpText);
  }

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
  }

  // ==================== Private Methods ====================

  private getEffectiveKey(id: string, defaultKey: string, customKey?: string): string {
    if (customKey) return customKey;

    // Check preferences for saved custom key
    const savedKey = getPrefDynamic(`shortcuts.${id}`) as string;
    if (savedKey) return savedKey;

    return defaultKey;
  }

  private loadCustomShortcuts(): void {
    // This is handled when shortcuts are registered via getEffectiveKey
  }

  private registerGlobalHandler(): void {
    this.keyHandler = (ev: KeyboardEvent) => {
      if (ev.type !== 'keydown') return;

      const currentKey = {
        ctrl: ev.ctrlKey,
        alt: ev.altKey,
        shift: ev.shiftKey,
        meta: ev.metaKey,
        key: ev.key.toLowerCase()
      };

      // Respect other plugins: if someone already handled this key in capture phase, skip
      if (ev.defaultPrevented) return;

      // Check each registered shortcut
      for (const shortcut of this.shortcuts.values()) {
        if (!shortcut.enabled) continue;

        if (shortcut.context && shortcut.context !== "global") {
          if (!this.isContextActive(shortcut.context)) {
            continue;
          }
        }

        const targetKey = this.parseKeyCombo(shortcut.currentKey);
        if (this.keysMatch(currentKey, targetKey)) {
          ev.preventDefault();
          ev.stopPropagation(); // Prevent capture-phase handlers in other plugins from also acting
          const result = shortcut.action();
          if (result && typeof result.catch === 'function') {
            result.catch((e: any) => logError(`Shortcut error: ${shortcut.id}`, e));
          }
          return;
        }
      }
    };

    for (const win of Zotero.getMainWindows()) {
      win.addEventListener('keydown', this.keyHandler, true);
    }
  }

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

  private keysMatch(a: ParsedKeyCombo, b: ParsedKeyCombo): boolean {
    return a.ctrl === b.ctrl &&
           a.alt === b.alt &&
           a.shift === b.shift &&
           a.meta === b.meta &&
           a.key === b.key;
  }

  private isContextActive(context: ShortcutContext): boolean {
    switch (context) {
      case "global":
        return true;

      case "chat": {
        // Check if chat window/panel is focused
        const activeWindow = (globalThis as any).window?.document.activeElement;
        return (
          activeWindow?.closest?.("#leadero-chat") !== null ||
          activeWindow?.closest?.(".leadero-chat") !== null
        );
      }

      case "reader":
        return (Zotero as any).Zotero_Tabs?.selectedType === "reader";

      case "library": {
        // Check if library view is active
        const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
        return zoteroPane !== null;
      }

      default:
        return true;
    }
  }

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

const shortcutManager = new ShortcutManager();
registerShortcutManager(shortcutManager);

export const defaultShortcuts: ShortcutConfig[] = [
  {
    id: "chat.open",
    name: "Open Chat Window",
    description: "Open or focus the Leadero chat window",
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
    description: "Quickly ask Leadero about selected item",
    defaultKey: "control,shift,a",
    action: async () => {
      const addon = (window as any).Zotero.Leadero;
      if (addon?.hooks?.onShortcuts) {
        await addon.hooks.onShortcuts("askLeadero");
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
      const addon = (window as any).Zotero.Leadero;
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

  {
    id: "item.summarize",
    name: "Summarize Item",
    description: "Summarize selected item",
    defaultKey: "control,shift,s",
    action: async () => {
      const addon = (window as any).Zotero.Leadero;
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
      const addon = (window as any).Zotero.Leadero;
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
      const addon = (window as any).Zotero.Leadero;
      if (addon?.hooks?.onShortcuts) {
        await addon.hooks.onShortcuts("findRelated");
      }
    },
    context: "library",
    customizable: true,
    category: "Library",
  },
  {
    id: "item.findPdf",
    name: "Find PDF",
    description: "Find and attach PDF for selected item",
    defaultKey: "control,shift,f",
    action: async () => {
      const addon = (window as any).Zotero.Leadero;
      if (addon?.hooks?.onShortcuts) {
        await addon.hooks.onShortcuts("findPdf");
      }
    },
    context: "library",
    customizable: true,
    category: "Library",
  },
  {
    id: "item.semanticSearch",
    name: "Semantic Search",
    description: "Open the command palette focused on search",
    defaultKey: "control,shift,q",
    action: async () => {
      // Search 从一级导航降级为 ⌘K palette 可达的深度面板。直达面板会跳进
      // 一个 nav 里看不到的地方（"我现在在哪"的困惑），故改为唤起 palette，
      // 用户看到去向后再进搜索。
      const { hubWindowManager } = await import("../hub/HubWindowManager");
      await hubWindowManager.openHub();
      hubWindowManager.getBridge()?.setActiveTab('', true);
    },
    context: "global",
    customizable: true,
    category: "Search",
  },
  {
    id: "item.importArticle",
    name: "Import Article",
    description: "Import article by DOI/URL/title",
    defaultKey: "control,shift,i",
    action: async () => {
      await chatWindowManager.openChat();
      // Focus input for user to type DOI/URL
      const chat = chatWindowManager.getActiveChat();
      if (chat) {
        const input = (chat as any).inputElement as HTMLTextAreaElement | null;
        if (input) input.focus();
      }
    },
    context: "global",
    customizable: true,
    category: "Import",
  },
  {
    id: "item.suggestTags",
    name: "Suggest Tags",
    description: "Suggest tags for selected items",
    defaultKey: "control,shift,t",
    action: async () => {
      const addon = (window as any).Zotero.Leadero;
      if (addon?.hooks?.onShortcuts) {
        await addon.hooks.onShortcuts("suggestTags");
      }
    },
    context: "library",
    customizable: true,
    category: "Library",
  },
  {
    id: "item.copyItemFiles",
    name: "Copy Item Files",
    description: "Copy PDF files of selected items to clipboard",
    defaultKey: "control,shift,c",
    action: async () => {
      const addon = (window as any).Zotero.Leadero;
      if (addon?.hooks?.onShortcuts) {
        await addon.hooks.onShortcuts("copyItemFiles");
      }
    },
    context: "library",
    customizable: true,
    category: "Library",
  },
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

export function registerDefaultShortcuts(): void {
  for (const config of defaultShortcuts) {
    shortcutManager.register(config);
  }
}

export default shortcutManager;
