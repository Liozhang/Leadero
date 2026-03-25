/**
 * BaseChannel - Abstract base class for all Channel implementations
 *
 * Provides common functionality to reduce code duplication:
 * - State management (initialized, messageCallback)
 * - Unified configuration access
 * - Default isEnabled() implementation
 * - Safe message callback execution
 * - Base cleanup logic
 *
 * @module core/channel/channels/BaseChannel
 */

import type { IChannel, ChannelMessage, ChannelType } from "../../../types/channel";
import { getPref } from "../../../utils/prefs";
import { log, logError } from "../../../utils/logger";

/**
 * Abstract base class for all Channel implementations
 * Implements common IChannel functionality and provides utility methods
 */
export abstract class BaseChannel implements IChannel {
  // ========== Public Properties (must be defined by subclasses) ==========
  abstract readonly id: ChannelType;
  abstract readonly name: string;

  // ========== Protected State ==========
  protected initialized = false;
  protected messageCallback: ((msg: ChannelMessage) => Promise<void>) | null = null;

  // ========== Abstract Methods (must be implemented by subclasses) ==========

  /**
   * Initialize the channel
   * Subclasses should establish connections, start polling, etc.
   */
  abstract initialize(): Promise<void>;

  /**
   * Send a message through this channel
   * @param message - The message content to send
   * @param chatId - The target chat/channel ID
   */
  abstract sendMessage(message: string, chatId: string): Promise<void>;

  /**
   * Destroy the channel and clean up resources
   * Subclasses should close connections, stop timers, etc.
   */
  abstract destroy(): Promise<void>;

  /**
   * Check if required credentials are configured
   * Used by default isEnabled() implementation
   */
  protected abstract hasCredentials(): boolean;

  // ========== IChannel Interface Implementation ==========

  /**
   * Register a callback for incoming messages
   * @param callback - Function to call when a message is received
   */
  onMessage(callback: (message: ChannelMessage) => Promise<void>): void {
    this.messageCallback = callback;
  }

  /**
   * Check if this channel is enabled and configured
   * @returns true if the channel is enabled in preferences and has credentials
   */
  isEnabled(): boolean {
    return (
      this.getConfig<boolean>("enabled") === true &&
      this.hasCredentials()
    );
  }

  // ========== Protected Utility Methods ==========

  /**
   * Get a configuration value from Zotero preferences
   * Uses the pattern: channel.{channelId}.{key}
   *
   * @param key - The configuration key (without prefix)
   * @returns The configuration value, or undefined if not set
   *
   * @example
   * // In DiscordChannel:
   * const token = this.getConfig<string>("botToken");
   * // Reads from: channel.discord.botToken
   */
  protected getConfig<T = any>(key: string): T {
    return getPref(`channel.${this.id}.${key}`) as T;
  }

  /**
   * Safely emit a message to the registered callback
   * Handles errors and logs them, preventing callback errors from breaking the channel
   *
   * @param message - The message to emit
   */
  protected async emitMessage(message: ChannelMessage): Promise<void> {
    if (!this.messageCallback) {
      log(`[${this.id}] No message callback set, dropping message: ${message.content?.substring(0, 50)}...`);
      return;
    }

    try {
      await this.messageCallback(message);
    } catch (e) {
      logError(`[${this.id}] Message handler error for message ${message.id}:`, e);
      // Don't rethrow - prevent one bad message from breaking the channel
    }
  }

  /**
   * Base cleanup logic called by subclass destroy() methods
   * Subclasses should call this.baseDestroy() at the end of their destroy() method
   */
  protected async baseDestroy(): Promise<void> {
    this.initialized = false;
    this.messageCallback = null;
  }

  // ========== Utility Methods ==========

  /**
   * Check if the channel has been initialized
   */
  protected isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Set the initialized state
   * Used by subclasses to signal when initialization is complete
   */
  protected setInitialized(value: boolean): void {
    this.initialized = value;
  }
}
