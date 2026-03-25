/**
 * HTTPPollingChannel - Base class for HTTP long-polling channels
 *
 * Provides unified polling management for channels like Telegram and Matrix.
 * Extends BaseChannel and handles polling timers, error recovery, and lifecycle.
 *
 * @module core/channel/channels/HTTPPollingChannel
 */

import type { ChannelMessage, ChannelType } from "../../../types/channel";
import { BaseChannel } from "./BaseChannel";
import { log, logError } from "../../../utils/logger";

/**
 * Abstract base class for HTTP long-polling channels
 * Handles polling timer management and delegates poll logic to subclasses
 */
export abstract class HTTPPollingChannel extends BaseChannel {
  // ========== Protected State ==========
  protected pollTimer: number | null = null;
  protected lastSyncId = "";

  // ========== Abstract Methods (must be implemented by subclasses) ==========

  /**
   * Get the polling interval in milliseconds
   * Subclasses should return their desired polling frequency
   */
  protected abstract getPollInterval(): number;

  /**
   * Perform a single poll operation
   * Subclasses should implement their specific polling logic
   */
  protected abstract pollOnce(): Promise<void>;

  // ========== BaseChannel Implementation ==========

  /**
   * Initialize the polling channel
   */
  async initialize(): Promise<void> {
    if (!this.hasCredentials()) {
      logError(`[${this.id}] No credentials configured`);
      return;
    }

    if (this.isInitialized()) {
      log(`[${this.id}] Already initialized`);
      return;
    }

    try {
      // Perform initial sync
      await this.pollOnce();

      // Start regular polling
      this.startPolling();

      this.setInitialized(true);
      log(`[${this.id}] HTTP polling channel initialized`);

    } catch (e) {
      logError(`[${this.id}] Failed to initialize:`, e);
      throw e;
    }
  }

  /**
   * Send a message through the channel
   * Default implementation uses HTTP POST
   *
   * @param message - The message content
   * @param chatId - The target chat ID
   */
  async sendMessage(message: string, chatId: string): Promise<void> {
    // Default implementation - subclasses can override
    await this.sendHTTPMessage(message, chatId);
  }

  /**
   * Destroy the polling channel
   */
  async destroy(): Promise<void> {
    this.setInitialized(false);
    this.stopPolling();
    await this.baseDestroy();
    log(`[${this.id}] HTTP polling channel destroyed`);
  }

  // ========== Protected Utility Methods ==========

  /**
   * Start the polling timer
   */
  protected startPolling(): void {
    if (this.pollTimer) {
      return; // Already polling
    }

    const interval = this.getPollInterval();

    this.pollTimer = (setInterval as any)(
      async () => {
        if (!this.isInitialized()) {
          this.stopPolling();
          return;
        }

        try {
          await this.pollOnce();
        } catch (e) {
          logError(`[${this.id}] Poll error:`, e);
          // Continue polling despite errors
        }
      },
      interval,
    ) as unknown as number;

    log(`[${this.id}] Polling started (interval: ${interval}ms)`);
  }

  /**
   * Stop the polling timer
   */
  protected stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
      log(`[${this.id}] Polling stopped`);
    }
  }

  /**
   * Restart the polling timer
   * Useful when the poll interval changes
   */
  protected restartPolling(): void {
    this.stopPolling();
    if (this.isInitialized()) {
      this.startPolling();
    }
  }

  /**
   * Update the sync ID (for incremental polling)
   *
   * @param syncId - The new sync ID
   */
  protected updateSyncId(syncId: string): void {
    this.lastSyncId = syncId;
  }

  /**
   * Get the current sync ID
   */
  protected getSyncId(): string {
    return this.lastSyncId;
  }

  // ========== Abstract/Overridable Methods ==========

  /**
   * Send an HTTP message (default implementation)
   * Subclasses should override this with their specific API call
   *
   * @param message - The message content
   * @param chatId - The target chat ID
   */
  protected async sendHTTPMessage(message: string, chatId: string): Promise<void> {
    // Default implementation - subclasses should override
    throw new Error(`[${this.id}] sendHTTPMessage() must be implemented by subclass`);
  }

  /**
   * Optional hook called before each poll
   * Subclasses can override for custom pre-poll logic
   */
  protected beforePoll?(): Promise<void> | void;

  /**
   * Optional hook called after each successful poll
   * Subclasses can override for custom post-poll logic
   */
  protected afterPoll?(): Promise<void> | void;

  /**
   * Optional hook called when a poll fails
   * Subclasses can override for custom error handling
   *
   * @param error - The error that occurred
   */
  protected onPollError?(error: any): Promise<void> | void;
}
