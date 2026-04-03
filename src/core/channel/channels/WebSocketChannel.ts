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
  protected abstract getWebSocketConfig(): Promise<WebSocketConfig>;

  /**
   * Handle a WebSocket message
   * Subclasses should parse the message and call emitMessage() when appropriate
   *
   * @param data - The parsed WebSocket message data
   */
  protected abstract handleWebSocketMessage(data: any): Promise<void>;

  // ========== BaseChannel Implementation ==========

  async initialize(): Promise<void> {
    if (!this.hasCredentials()) {
      return;
    }

    if (this.isInitialized()) {
      return;
    }

    try {
      const config = await this.getWebSocketConfig();
      const callbacks: WebSocketCallbacks = {
        onMessage: (data) => this.handleWebSocketMessage(data),
        onConnect: () => {
          this.onWebSocketConnect?.();
        },
        onError: (e) => {
          this.onWebSocketError?.(e);
        },
        onDisconnect: () => {
          this.onWebSocketDisconnect?.();
        },
      };

      this.wsManager = new WebSocketManager(config, callbacks);
      await this.wsManager.connect();

      this.setInitialized(true);

    } catch (e) {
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

  async destroy(): Promise<void> {
    await this.wsManager?.disconnect();
    this.wsManager = null;
    await this.baseDestroy();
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
