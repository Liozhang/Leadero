/**
 * WebSocketManager - Unified WebSocket connection management
 *
 * Provides:
 * - Connect/disconnect management
 * - Auto-reconnect with exponential backoff
 * - Heartbeat support
 * - Message queue (offline buffering)
 * - Unified event handling
 *
 * @module core/channel/utils/WebSocketManager
 */

import { log, logError } from "../../../utils/logger";

/**
 * WebSocket configuration
 */
export interface WebSocketConfig {
  /**
   * WebSocket URL (can be a string or a function that returns a string)
   * Function form is useful when URL needs to be fetched from an API
   */
  url: string | (() => string) | (() => Promise<string>);

  /**
   * Heartbeat configuration
   */
  heartbeat?: {
    /**
     * Heartbeat interval in milliseconds
     */
    interval: number;
    /**
     * Function that returns the heartbeat payload to send
     */
    payload: () => any;
  };

  /**
   * Reconnect configuration
   */
  reconnect?: {
    /**
     * Maximum number of reconnection attempts
     */
    maxAttempts: number;
    /**
     * Initial delay before first reconnection attempt (ms)
     */
    delay: number;
    /**
     * Multiplier for exponential backoff (e.g., 1.5 = 50% increase each attempt)
     */
    backoffMultiplier: number;
  };
}

/**
 * WebSocket event callbacks
 */
export interface WebSocketCallbacks {
  /**
   * Called when a message is received
   */
  onMessage: (data: any) => Promise<void>;

  /**
   * Called when WebSocket connects successfully
   */
  onConnect?: () => void;

  /**
   * Called when an error occurs
   */
  onError?: (error: any) => void;

  /**
   * Called when WebSocket disconnects
   */
  onDisconnect?: () => void;
}

/**
 * WebSocket connection state
 */
enum ConnectionState {
  DISCONNECTED = "disconnected",
  CONNECTING = "connecting",
  CONNECTED = "connected",
  DESTROYED = "destroyed",
}

/**
 * WebSocket Manager
 * Manages WebSocket lifecycle with auto-reconnect, heartbeat, and message queue
 */
export class WebSocketManager {
  // ========== Private State ==========
  private ws: WebSocket | null = null;
  private config: WebSocketConfig;
  private callbacks: WebSocketCallbacks;
  private state = ConnectionState.DISCONNECTED;

  // Heartbeat management
  private heartbeatTimer: number | null = null;
  private heartbeatInterval: number | null = null;

  // Reconnect management
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private isManualDisconnect = false;

  // Message queue for offline buffering
  private messageQueue: any[] = [];

  // ========== Constructor ==========

  constructor(config: WebSocketConfig, callbacks: WebSocketCallbacks) {
    this.config = config;
    this.callbacks = callbacks;
  }

  // ========== Public Methods ==========

  /**
   * Connect to the WebSocket server
   * If already connected, does nothing
   */
  async connect(): Promise<void> {
    if (this.state === ConnectionState.CONNECTED || this.state === ConnectionState.CONNECTING) {
      log("[WebSocketManager] Already connected or connecting, skipping");
      return;
    }

    if (this.state === ConnectionState.DESTROYED) {
      logError("[WebSocketManager] Cannot connect: manager is destroyed");
      return;
    }

    this.state = ConnectionState.CONNECTING;

    try {
      const url = await this.getWebSocketUrl();
      this.ws = new WebSocket(url);
      this.setupEventHandlers();
      log("[WebSocketManager] Connecting to WebSocket");
    } catch (e) {
      logError("[WebSocketManager] Failed to create WebSocket:", e);
      this.state = ConnectionState.DISCONNECTED;
      this.scheduleReconnect();
      throw e;
    }
  }

  /**
   * Disconnect from the WebSocket server
   * Stops auto-reconnect and cleans up resources
   */
  async disconnect(): Promise<void> {
    this.state = ConnectionState.DESTROYED;
    this.isManualDisconnect = true;

    // Clear timers
    this.clearReconnectTimer();
    this.stopHeartbeat();

    // Close WebSocket
    if (this.ws) {
      try {
        this.ws.close();
      } catch (e) {
        logError("[WebSocketManager] Error closing WebSocket:", e);
      } finally {
        this.ws = null;
      }
    }

    // Clear message queue
    this.messageQueue = [];

    log("[WebSocketManager] Disconnected and destroyed");
  }

  /**
   * Send a message through the WebSocket
   * If not connected, the message is queued for later delivery
   *
   * @param data - The data to send (will be JSON stringified)
   */
  send(data: any): void {
    if (this.state === ConnectionState.DESTROYED) {
      logError("[WebSocketManager] Cannot send: manager is destroyed");
      return;
    }

    const payload = JSON.stringify(data);

    if (this.ws?.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(payload);
      } catch (e) {
        logError("[WebSocketManager] Error sending message:", e);
        // Queue for retry
        this.messageQueue.push(data);
      }
    } else {
      // Queue for when connection is established
      this.messageQueue.push(data);
      log(`[WebSocketManager] Message queued (connection not ready, queue size: ${this.messageQueue.length})`);
    }
  }

  /**
   * Update the heartbeat interval
   * Called when the server sends a new heartbeat interval
   *
   * @param interval - New heartbeat interval in milliseconds
   */
  updateHeartbeatInterval(interval: number): void {
    this.heartbeatInterval = interval;
    if (this.state === ConnectionState.CONNECTED) {
      this.restartHeartbeat();
    }
  }

  /**
   * Check if the WebSocket is currently connected
   */
  isConnected(): boolean {
    return this.state === ConnectionState.CONNECTED &&
           this.ws?.readyState === WebSocket.OPEN;
  }

  /**
   * Get the current connection state
   */
  getState(): ConnectionState {
    return this.state;
  }

  // ========== Private Methods ==========

  /**
   * Get the WebSocket URL from config
   * Handles both string and function forms
   */
  private async getWebSocketUrl(): Promise<string> {
    if (typeof this.config.url === "string") {
      return this.config.url;
    }
    return await this.config.url();
  }

  /**
   * Set up WebSocket event handlers
   */
  private setupEventHandlers(): void {
    if (!this.ws) return;

    this.ws.onopen = () => {
      this.state = ConnectionState.CONNECTED;
      this.reconnectAttempts = 0;
      this.startHeartbeat();
      this.flushMessageQueue();
      this.callbacks.onConnect?.();
      log("[WebSocketManager] Connected");
    };

    this.ws.onmessage = async (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data);
        await this.callbacks.onMessage(data);
      } catch (e) {
        this.callbacks.onError?.(e);
      }
    };

    this.ws.onerror = (e) => {
      this.callbacks.onError?.(e);
    };

    this.ws.onclose = () => {
      const wasConnected = this.state === ConnectionState.CONNECTED;
      this.state = ConnectionState.DISCONNECTED;
      this.stopHeartbeat();

      if (!this.isManualDisconnect) {
        this.callbacks.onDisconnect?.();

        // Only reconnect if we were previously connected
        if (wasConnected) {
          this.scheduleReconnect();
        }
      }
    };
  }

  /**
   * Send all queued messages
   */
  private flushMessageQueue(): void {
    if (this.messageQueue.length === 0) return;

    log(`[WebSocketManager] Flushing ${this.messageQueue.length} queued messages`);

    while (this.messageQueue.length > 0 && this.ws?.readyState === WebSocket.OPEN) {
      const message = this.messageQueue.shift();
      if (message) {
        try {
          this.ws.send(JSON.stringify(message));
        } catch (e) {
          logError("[WebSocketManager] Error sending queued message:", e);
          // Put it back at the front of the queue
          this.messageQueue.unshift(message);
          break;
        }
      }
    }
  }

  /**
   * Start heartbeat with configured interval
   */
  private startHeartbeat(): void {
    this.stopHeartbeat();

    const interval = this.heartbeatInterval || this.config.heartbeat?.interval;
    if (!interval) return;

    this.heartbeatTimer = (setInterval as any)(
      () => {
        if (this.ws?.readyState === WebSocket.OPEN && this.config.heartbeat) {
          const payload = this.config.heartbeat.payload();
          this.send(payload);
        }
      },
      interval,
    ) as unknown as number;

    log(`[WebSocketManager] Heartbeat started (interval: ${interval}ms)`);
  }

  /**
   * Stop heartbeat
   */
  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  /**
   * Restart heartbeat (e.g., when interval changes)
   */
  private restartHeartbeat(): void {
    this.stopHeartbeat();
    this.startHeartbeat();
  }

  /**
   * Schedule a reconnection attempt
   */
  private scheduleReconnect(): void {
    if (!this.config.reconnect) {
      log("[WebSocketManager] No reconnect config, not scheduling reconnect");
      return;
    }

    const maxAttempts = this.config.reconnect.maxAttempts;
    if (this.reconnectAttempts >= maxAttempts) {
      logError(`[WebSocketManager] Max reconnect attempts (${maxAttempts}) reached`);
      return;
    }

    // Calculate delay with exponential backoff
    const baseDelay = this.config.reconnect.delay;
    const multiplier = this.config.reconnect.backoffMultiplier;
    const delay = Math.floor(baseDelay * Math.pow(multiplier, this.reconnectAttempts));

    log(`[WebSocketManager] Scheduling reconnect attempt ${this.reconnectAttempts + 1}/${maxAttempts} in ${delay}ms`);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectAttempts++;
      this.connect();
    }, delay) as unknown as number;
  }

  /**
   * Clear the reconnect timer
   */
  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
