import type { ChannelMessage, ChannelType } from "../../../types/channel";
import { WebSocketChannel } from "./WebSocketChannel";
import { WebSocketConfig } from "../utils/WebSocketManager";
import { HTTPClient } from "../utils/HTTPClient";
import { log } from "../../../utils/logger";

/**
 * Slack channel using Socket Mode WebSocket.
 * Requires a Slack App with Socket Mode enabled.
 */
export class SlackChannel extends WebSocketChannel {
  readonly id: ChannelType = "slack";
  readonly name = "Slack";

  private httpClient: HTTPClient;

  constructor() {
    super();
    this.httpClient = new HTTPClient();
  }

  // ========== WebSocketChannel Abstract Methods ==========

  protected getWebSocketConfig(): WebSocketConfig {
    return {
      url: async () => {
        const botToken = this.getConfig<string>("botToken");
        if (!botToken) {
          throw new Error("Slack bot token not configured");
        }

        const response = await this.httpClient.post<any>(
          "https://slack.com/api/apps.connections.open",
          {},
          {
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${botToken}`,
            },
            timeout: 10000,
          },
        );

        if (!response.ok || !response.url) {
          throw new Error(`Failed to open Slack Socket Mode: ${response.error}`);
        }

        return response.url;
      },
      reconnect: {
        maxAttempts: 5,
        delay: 5000,
        backoffMultiplier: 1.5,
      },
    };
  }

  protected async handleWebSocketMessage(data: any): Promise<void> {
    if (data.type === "events_api" && data.event?.type === "message") {
      const event = data.event;

      // Ignore bot messages
      if (event.bot_id) return;

      const msg: ChannelMessage = {
        id: data.event_id || `${Date.now()}`,
        channelId: event.channel,
        userId: event.user || "",
        userName: event.user || "Unknown",
        content: event.text || "",
        timestamp: event.ts ? parseFloat(event.ts) * 1000 : Date.now(),
      };

      // Acknowledge the event
      this.sendAck(data.envelope_id);

      await this.emitMessage(msg);
    } else if (data.type === "hello") {
      log("[Slack] Socket Mode hello received");
    }
  }

  // ========== BaseChannel Abstract Methods ==========

  protected hasCredentials(): boolean {
    return !!this.getConfig<string>("botToken");
  }

  async sendMessage(message: string, channelId: string): Promise<void> {
    const botToken = this.getConfig<string>("botToken");
    if (!botToken) return;

    await this.httpClient.post(
      "https://slack.com/api/chat.postMessage",
      {
        channel: channelId,
        text: message,
      },
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${botToken}`,
        },
        timeout: 10000,
      },
    );
  }

  // ========== Optional Hooks ==========

  protected onWebSocketConnect(): void {
    log("[Slack] WebSocket connected");
  }

  protected onWebSocketError(error: any): void {
    log("[Slack] WebSocket error:", error);
  }

  protected onWebSocketDisconnect(): void {
    log("[Slack] WebSocket disconnected");
  }

  // ========== Private Methods ==========

  private sendAck(envelopeId: string): void {
    this.sendWebSocketMessage({ envelope_id: envelopeId });
  }
}
