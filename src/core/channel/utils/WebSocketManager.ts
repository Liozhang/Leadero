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

export interface WebSocketConfig {
  /**
   * WebSocket URL (can be a string or a function that returns a string)
   * Function form is useful when URL needs to be fetched from an API
   */
  url: string | (() => string) | (() => Promise<string>);

  heartbeat?: {
    interval: number;
    payload: () => any;
  };

  reconnect?: {
    maxAttempts: number;
    delay: number;
    /**
     * Multiplier for exponential backoff (e.g., 1.5 = 50% increase each attempt)
     */
    backoffMultiplier: number;
  };
}

export interface WebSocketCallbacks {
  onMessage: (data: any) => Promise<void>;

  onConnect?: () => void;

  onError?: (error: any) => void;

  onDisconnect?: () => void;
}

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
  private static readonly MAX_QUEUE_SIZE = 100;

  // ========== Private State ==========
  private ws: WebSocket | null = null;
  private config: WebSocketConfig;
  private callbacks: WebSocketCallbacks;
  private state = ConnectionState.DISCONNECTED;

  private heartbeatTimer: number | null = null;
  private heartbeatInterval: number | null = null;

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
      return;
    }

    if (this.state === ConnectionState.DESTROYED) {
      return;
    }

    this.state = ConnectionState.CONNECTING;

    try {
      const url = await this.getWebSocketUrl();
      this.ws = new WebSocket(url);
      this.setupEventHandlers();
    } catch (e) {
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

    this.clearReconnectTimer();
    this.stopHeartbeat();

    if (this.ws) {
      try {
        this.ws.close();
      } catch (e) {
      } finally {
        this.ws = null;
      }
    }

    this.messageQueue = [];

  }

  /**
   * Send a message through the WebSocket
   * If not connected, the message is queued for later delivery
   *
   * @param data - The data to send (will be JSON stringified)
   */
  send(data: any): void {
    if (this.state === ConnectionState.DESTROYED) {
      return;
    }

    const payload = JSON.stringify(data);

    if (this.ws?.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(payload);
      } catch (e) {
        if (this.messageQueue.length >= WebSocketManager.MAX_QUEUE_SIZE) {
          this.messageQueue.shift();
        }
        this.messageQueue.push(data);
      }
    } else {
      // Queue for when connection is established
      if (this.messageQueue.length >= WebSocketManager.MAX_QUEUE_SIZE) {
        this.messageQueue.shift();
      }
      this.messageQueue.push(data);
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

  isConnected(): boolean {
    return this.state === ConnectionState.CONNECTED &&
           this.ws?.readyState === WebSocket.OPEN;
  }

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

  private setupEventHandlers(): void {
    if (!this.ws) return;

    this.ws.onopen = () => {
      this.state = ConnectionState.CONNECTED;
      this.reconnectAttempts = 0;
      this.startHeartbeat();
      this.flushMessageQueue();
      this.callbacks.onConnect?.();
    };

    this.ws.onmessage = async (event: any) => {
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

  private flushMessageQueue(): void {
    if (this.messageQueue.length === 0) return;


    while (this.messageQueue.length > 0 && this.ws?.readyState === WebSocket.OPEN) {
      const message = this.messageQueue.shift();
      if (message) {
        try {
          this.ws.send(JSON.stringify(message));
        } catch (e) {
          // Put it back at the front of the queue
          this.messageQueue.unshift(message);
          break;
        }
      }
    }
  }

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

  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private restartHeartbeat(): void {
    this.stopHeartbeat();
    this.startHeartbeat();
  }

  private scheduleReconnect(): void {
    if (!this.config.reconnect) {
      return;
    }

    const maxAttempts = this.config.reconnect.maxAttempts;
    if (this.reconnectAttempts >= maxAttempts) {
      return;
    }

    // Calculate delay with exponential backoff
    const baseDelay = this.config.reconnect.delay;
    const multiplier = this.config.reconnect.backoffMultiplier;
    const delay = Math.floor(baseDelay * Math.pow(multiplier, this.reconnectAttempts));


    this.reconnectTimer = setTimeout(() => {
      this.reconnectAttempts++;
      this.connect();
    }, delay) as unknown as number;
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
