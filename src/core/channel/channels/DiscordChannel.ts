/**
 * DiscordChannel - Discord bot integration using WebSocket Gateway
 *
 * Provides Discord bot functionality through WebSocket Gateway and HTTP API.
 * Extends WebSocketChannel for WebSocket management and HTTPClient for API calls.
 *
 * @module core/channel/channels/DiscordChannel
 */

import type { ChannelMessage, ChannelType } from "../../../types/channel";
import { WebSocketChannel } from "./WebSocketChannel";
import { HTTPClient } from "../utils/HTTPClient";
import { log } from "../../../utils/logger";

/**
 * Discord gateway payload structure
 */
interface DiscordPayload {
  op: number;
  d?: any;
  t?: string;
  s?: number;
}

/**
 * Discord channel implementation using WebSocket Gateway
 */
export class DiscordChannel extends WebSocketChannel {
  readonly id: ChannelType = "discord";
  readonly name = "Discord";

  // ========== Discord-specific State ==========
  private httpClient: HTTPClient;
  private sequence: number | null = null;
  private sessionId: string | null = null;
  private resumeUrl: string | null = null;
  private heartbeatTimer: number | null = null;

  constructor() {
    super();
    this.httpClient = new HTTPClient(50); // Discord allows 50 requests/second
  }

  // ========== WebSocketChannel Abstract Methods ==========

  /**
   * Get Discord WebSocket configuration
   */
  protected async getWebSocketConfig(): Promise<{ url: string }> {
    const botToken = this.getConfig<string>("botToken");
    if (!botToken) {
      throw new Error("Discord bot token not configured");
    }

    // Get gateway URL from Discord API
    const data = await this.httpClient.get<any>("https://discord.com/api/v10/gateway");
    const gatewayUrl = data.url || "wss://gateway.discord.gg";

    return {
      url: `${gatewayUrl}?v=10&encoding=json`,
    };
  }

  /**
   * Handle Discord gateway messages
   */
  protected async handleWebSocketMessage(payload: DiscordPayload): Promise<void> {
    const { op, d, t, s } = payload;

    if (s) this.sequence = s;

    switch (op) {
      case 10: // Hello
        this.startHeartbeat(d.heartbeat_interval);
        await this.identify();
        break;

      case 11: // Heartbeat ACK
        // Acknowledged, no action needed
        break;

      case 0: // Dispatch
        this.handleDispatch(t, d);
        break;
    }
  }

  /**
   * Check if required credentials are configured
   */
  protected hasCredentials(): boolean {
    return !!this.getConfig<string>("botToken");
  }

  // ========== BaseChannel Abstract Methods ==========

  /**
   * Send a message through Discord HTTP API
   */
  async sendMessage(message: string, channelId: string): Promise<void> {
    const botToken = this.getConfig<string>("botToken");
    if (!botToken) {
      throw new Error("Discord bot token not configured");
    }

    await this.httpClient.post(
      `https://discord.com/api/v10/channels/${channelId}/messages`,
      { content: message },
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bot ${botToken}`,
        },
      },
    );
  }

  // ========== Optional Hooks ==========

  /**
   * Called when WebSocket connects
   */
  protected onWebSocketConnect(): void {
    log(`[Discord] WebSocket connected`);
  }

  /**
   * Called when WebSocket disconnects
   */
  protected onWebSocketDisconnect(): void {
    log(`[Discord] WebSocket disconnected`);
  }

  // ========== Private Methods ==========

  /**
   * Identify with Discord gateway or resume existing session
   */
  private async identify(): Promise<void> {
    const botToken = this.getConfig<string>("botToken");

    if (this.resumeUrl && this.sessionId && this.sequence) {
      // Resume existing session
      this.sendWebSocketMessage({
        op: 6,
        d: {
          token: botToken,
          session_id: this.sessionId,
          seq: this.sequence,
        },
      });
    } else {
      // New connection - identify
      this.sendWebSocketMessage({
        op: 2,
        d: {
          token: botToken,
          intents: 1 << 9, // MESSAGE_CONTENT intent
          properties: {
            os: "Zotero",
            browser: "ZoteroClaw",
            device: "ZoteroClaw",
          },
        },
      });
    }
  }

  /**
   * Handle Discord dispatch events
   */
  private handleDispatch(event: string | undefined, data: any): void {
    if (!event) return;

    switch (event) {
      case "READY":
        this.sessionId = data.session_id;
        this.resumeUrl = data.resume_gateway_url;
        log(`[Discord] Bot ready: ${data.user.username}`);
        break;

      case "MESSAGE_CREATE":
        // Ignore bot's own messages
        if (data.author?.bot) return;

        const msg: ChannelMessage = {
          id: data.id,
          channelId: data.channel_id,
          userId: data.author?.id || "",
          userName: data.author?.username || "Unknown",
          content: data.content,
          timestamp: Date.parse(data.timestamp),
        };

        this.emitMessage(msg);
        break;
    }
  }

  /**
   * Start Discord gateway heartbeat
   */
  private startHeartbeat(intervalMs: number): void {
    // Use WebSocketManager's heartbeat mechanism
    this.updateHeartbeatInterval(intervalMs);

    // Start sending heartbeat payloads
    const sendHeartbeat = () => {
      this.sendWebSocketMessage({
        op: 1,
        d: this.sequence,
      });
    };

    // Send first heartbeat immediately
    sendHeartbeat();

    // Set up interval
    this.heartbeatTimer = setInterval(sendHeartbeat, intervalMs) as any;
  }

  /**
   * Destroy the Discord channel and clean up resources
   */
  async destroy(): Promise<void> {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    await super.destroy();
  }
}
