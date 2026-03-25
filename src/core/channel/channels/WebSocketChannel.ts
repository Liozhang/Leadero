/**
 * WebSocketChannel - Base class for WebSocket-based channels
 *
 * Provides unified WebSocket management for channels like Discord and Slack.
 * Extends BaseChannel and uses WebSocketManager for connection handling.
 *
 * @module core/channel/channels/WebSocketChannel
 */

import type { ChannelMessage, ChannelType } from "../../../types/channel";
import { BaseChannel } from "./BaseChannel";
import { WebSocketManager, WebSocketConfig, WebSocketCallbacks } from "../utils/WebSocketManager";
import { log, logError } from "../../../utils/logger";

/**
 * Abstract base class for WebSocket-based channels
 * Handles WebSocket connection lifecycle and delegates message handling to subclasses
 */
export abstract class WebSocketChannel extends BaseChannel {
  // ========== Protected State ==========
  protected wsManager: WebSocketManager | null = null;

  // ========== Abstract Methods (must be implemented by subclasses) ==========

  /**
   * Get the WebSocket configuration
   * Subclasses should return the URL and optional heartbeat/reconnect settings
   */
  protected abstract getWebSocketConfig(): WebSocketConfig;

  /**
   * Handle a WebSocket message
   * Subclasses should parse the message and call emitMessage() when appropriate
   *
   * @param data - The parsed WebSocket message data
   */
  protected abstract handleWebSocketMessage(data: any): Promise<void>;

  // ========== BaseChannel Implementation ==========

  /**
   * Initialize the WebSocket connection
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
      const config = this.getWebSocketConfig();
      const callbacks: WebSocketCallbacks = {
        onMessage: (data) => this.handleWebSocketMessage(data),
        onConnect: () => {
          log(`[${this.id}] WebSocket connected`);
          this.onWebSocketConnect?.();
        },
        onError: (e) => {
          logError(`[${this.id}] WebSocket error:`, e);
          this.onWebSocketError?.(e);
        },
        onDisconnect: () => {
          log(`[${this.id}] WebSocket disconnected`);
          this.onWebSocketDisconnect?.();
        },
      };

      this.wsManager = new WebSocketManager(config, callbacks);
      await this.wsManager.connect();

      this.setInitialized(true);
      log(`[${this.id}] WebSocket channel initialized`);

    } catch (e) {
      logError(`[${this.id}] Failed to initialize:`, e);
      throw e;
    }
  }

  /**
   * Send a message (typically via HTTP API, not WebSocket)
   * Most WebSocket channels use HTTP API for sending messages
   *
   * @param message - The message content
   * @param chatId - The target chat/channel ID
   */
  async sendMessage(message: string, chatId: string): Promise<void> {
    // Default implementation - subclasses should override
    // Most channels use HTTP API for sending, not WebSocket
    throw new Error(`[${this.id}] sendMessage() must be implemented by subclass`);
  }

  /**
   * Destroy the WebSocket connection
   */
  async destroy(): Promise<void> {
    await this.wsManager?.disconnect();
    this.wsManager = null;
    await this.baseDestroy();
    log(`[${this.id}] WebSocket channel destroyed`);
  }

  // ========== Protected Utility Methods ==========

  /**
   * Send a message through the WebSocket
   *
   * @param data - The data to send (will be JSON stringified)
   */
  protected sendWebSocketMessage(data: any): void {
    this.wsManager?.send(data);
  }

  /**
   * Update the heartbeat interval
   * Called when the server sends a new heartbeat interval
   *
   * @param interval - New heartbeat interval in milliseconds
   */
  protected updateHeartbeatInterval(interval: number): void {
    this.wsManager?.updateHeartbeatInterval(interval);
  }

  /**
   * Check if the WebSocket is connected
   */
  protected isWebSocketConnected(): boolean {
    return this.wsManager?.isConnected() || false;
  }

  // ========== Optional Hooks (subclasses can override) ==========

  /**
   * Called when WebSocket connects
   * Subclasses can override for additional initialization
   */
  protected onWebSocketConnect?(): void;

  /**
   * Called when WebSocket disconnects
   * Subclasses can override for cleanup
   */
  protected onWebSocketDisconnect?(): void;

  /**
   * Called when WebSocket encounters an error
   * Subclasses can override for custom error handling
   */
  protected onWebSocketError?(error: any): void;
}
