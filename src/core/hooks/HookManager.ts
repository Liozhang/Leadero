/**
 * HookManager — User-configurable event hooks for the agent system.
 *
 * Built on top of AgentEventBus. Users can register hooks in preferences
 * that execute when specific agent events occur (session end, tool call,
 * fact remembered, error).
 *
 * Hook configuration is stored in Zotero prefs:
 *   extensions.zotero.leadero.hooks = JSON array of HookConfig
 */

import { agentEvents } from "../agent/AgentEventBus";
import { getPref } from "../../utils/prefs";

export interface HookConfig {
  event: string;
  action: string;
  enabled: boolean;
  description?: string;
}

export interface HookPayload {
  event: string;
  data?: any;
  timestamp: number;
}

/** Supported hook event types. */
export const HOOK_EVENTS = [
  "session:end",
  "tool:call",
  "memory:fact-remembered",
  "agent:error",
] as const;

export type HookEventType = (typeof HOOK_EVENTS)[number];

class HookManager {
  private initialized = false;
  private actionHandlers = new Map<string, (payload: HookPayload) => void | Promise<void>>();

  /**
   * Initialize: load hook configs from prefs and subscribe to events.
   */
  initialize(): void {
    if (this.initialized) return;

    agentEvents.on("session:end", (_event, data) => {
      this.dispatch("session:end", data);
    });
    agentEvents.on("memory:fact-remembered", (_event, data) => {
      this.dispatch("memory:fact-remembered", data);
    });
    agentEvents.on("agent:error", (_event, data) => {
      this.dispatch("agent:error", data);
    });
    agentEvents.on("tool:call", (_event, data) => {
      this.dispatch("tool:call", data);
    });

    this.initialized = true;
  }

  /**
   * Register a custom action handler.
   * Plugins and extensions can register handlers for custom hook actions.
   */
  registerAction(action: string, handler: (payload: HookPayload) => void | Promise<void>): void {
    this.actionHandlers.set(action, handler);
  }

  /**
   * Unregister a custom action handler.
   */
  unregisterAction(action: string): void {
    this.actionHandlers.delete(action);
  }

  /**
   * Get all configured hooks.
   */
  getHooks(): HookConfig[] {
    try {
      const raw = getPref("hooks.config" as any);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  /**
   * Save hook configuration.
   */
  saveHooks(hooks: HookConfig[]): void {
    const { setPref } = require("../../utils/prefs") as any;
    setPref("hooks.config", JSON.stringify(hooks));
  }

  /**
   * Add a hook configuration.
   */
  addHook(config: HookConfig): void {
    const hooks = this.getHooks();
    hooks.push(config);
    this.saveHooks(hooks);
  }

  /**
   * Remove a hook by index.
   */
  removeHook(index: number): void {
    const hooks = this.getHooks();
    hooks.splice(index, 1);
    this.saveHooks(hooks);
  }

  /**
   * Dispatch a hook event to matching enabled hooks.
   */
  private dispatch(event: string, data?: any): void {
    const hooks = this.getHooks();
    for (const hook of hooks) {
      if (!hook.enabled || hook.event !== event) continue;

      const handler = this.actionHandlers.get(hook.action);
      if (handler) {
        try {
          const payload: HookPayload = { event, data, timestamp: Date.now() };
          handler(payload);
        } catch {
          // Hook handler errors are silently ignored
        }
      }
    }
  }
}

export default new HookManager();
