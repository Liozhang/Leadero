/**
 * Zotero Plugins API Integration
 *
 * Inter-plugin communication
 */

import { log } from "../../utils/logger";

/**
 * Plugin event handler
 */
export type PluginEventHandler = (data: any) => void | Promise<void>;

/**
 * Plugins manager
 */
class PluginsManager {
  private eventHandlers: Map<string, Set<PluginEventHandler>> = new Map();

  /**
   * Get all loaded plugins
   */
  getLoadedPlugins(): Array<{ pluginID: string; name: string }> {
    try {
      const Plugins = (Zotero as any).Plugins;
      if (Plugins && Plugins.getLoaded) {
        const plugins = Plugins.getLoaded();
        return Object.entries(plugins).map(([id, data]: [string, any]) => ({
          pluginID: id,
          name: data?.manifest?.name || id,
        }));
      }

      return [
        { pluginID: addon.data.config.addonID, name: "Zotero Claw" },
      ];
    } catch (e) {
      log("Failed to get loaded plugins:", e);
      return [];
    }
  }

  /**
   * Emit event to other plugins
   */
  async emit(event: string, data: any): Promise<void> {
    try {
      const Plugins = (Zotero as any).Plugins;
      if (Plugins && Plugins.emit) {
        await Plugins.emit(`${addon.data.config.addonID}:${event}`, data);
        log(`Emitted event: ${addon.data.config.addonID}:${event}`);
      } else {
        log("Plugins.emit API not available");
      }
    } catch (e) {
      log(`Failed to emit event ${event}:`, e);
    }
  }

  /**
   * Listen to events from other plugins
   */
  async listen(
    event: string,
    handler: PluginEventHandler
  ): Promise<() => void> {
    try {
      const fullEvent = `${addon.data.config.addonRef}:${event}`;

      // Add to handlers
      if (!this.eventHandlers.has(fullEvent)) {
        this.eventHandlers.set(fullEvent, new Set());
      }
      this.eventHandlers.get(fullEvent)!.add(handler);

      // Register with Zotero if available
      const Plugins = (Zotero as any).Plugins;
      if (Plugins && Plugins.addObserver) {
        await Plugins.addObserver({
          notify: async (event: string, data: any) => {
            if (event === fullEvent) {
              await handler(data);
            }
          },
        });

        log(`Listening for plugin event: ${fullEvent}`);
      }

      // Return unsubscribe function
      return () => {
        this.eventHandlers.get(fullEvent)?.delete(handler);
      };
    } catch (e) {
      log(`Failed to listen for event ${event}:`, e);
      return () => {};
    }
  }

  /**
   * Broadcast to all plugins
   */
  async broadcast(data: any): Promise<void> {
    await this.emit("broadcast", data);
  }

  /**
   * Send message to specific plugin
   */
  async sendToPlugin(
    pluginID: string,
    message: any
  ): Promise<any> {
    try {
      const Plugins = (Zotero as any).Plugins;
      if (Plugins && Plugins.sendMessage) {
        return await Plugins.sendMessage(pluginID, message);
      }

      log("Plugins.sendMessage API not available");
      return null;
    } catch (e) {
      log(`Failed to send message to plugin ${pluginID}:`, e);
      return null;
    }
  }

  /**
   * Check if plugin is loaded
   */
  isPluginLoaded(pluginID: string): boolean {
    try {
      const plugins = this.getLoadedPlugins();
      return plugins.some(p => p.pluginID === pluginID);
    } catch {
      return false;
    }
  }

  /**
   * Get plugin info
   */
  getPluginInfo(pluginID: string): { name: string; version?: string } | null {
    try {
      const Plugins = (Zotero as any).Plugins;
      if (Plugins && Plugins.get) {
        const data = Plugins.get(pluginID);
        if (data) {
          return {
            name: data.manifest?.name || pluginID,
            version: data.manifest?.version,
          };
        }
      }
      return null;
    } catch (e) {
      log(`Failed to get plugin info for ${pluginID}:`, e);
      return null;
    }
  }
}

// Singleton instance
const pluginsManager = new PluginsManager();

// Export
export default pluginsManager;
export { PluginsManager };
