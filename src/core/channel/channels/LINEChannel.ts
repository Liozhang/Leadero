/**
 * LINE Channel Implementation
 *
 * LINE Messaging API for communication with LINE users.
 *
 * Setup:
 * 1. Create a LINE Developers account
 * 2. Create a Messaging API channel
 * 3. Get the Channel Access Token
 * 4. Configure the webhook URL (requires relay server for Zotero)
 * 5. For receiving messages, set up a relay server
 *
 * NOTE: Like DingTalk, LINE requires a webhook endpoint for receiving messages.
 * This implementation supports sending messages and polling from a relay server.
 *
 * @module core/channel/channels/LINEChannel
 */

import type { ChannelMessage, ChannelType } from "../../../types/channel";
import { BaseChannel } from "./BaseChannel";
import { HTTPClient } from "../utils/HTTPClient";
import { log, logError } from "../../../utils/logger";

interface LINEMessage {
  type: string;
  text: string;
}

interface LINEResponse {
  // LINE API response structure
}

interface LINEWebhookEvent {
  type: string;
  timestamp: number;
  source: {
    type: string;
    userId: string;
    groupId?: string;
    roomId?: string;
  };
  message: {
    id: string;
    type: string;
    text: string;
  };
  replyToken?: string;
}

/**
 * LINE Channel Implementation
 * Extends BaseChannel and uses HTTPClient for API calls
 */
export class LINEChannel extends BaseChannel {
  readonly id: ChannelType = "line";
  readonly name = "LINE";

  // ========== HTTP Client ==========
  private httpClient: HTTPClient;

  // ========== LINE Configuration ==========
  private apiBaseUrl = "https://api.line.me/v2/bot";
  private accessToken = "";
  private relayUrl = "";
  private pollTimer: number | null = null;

  constructor() {
    super();
    this.httpClient = new HTTPClient(10); // LINE allows ~10 req/sec
  }

  // ========== BaseChannel Implementation ==========

  /**
   * Initialize the LINE channel
   */
  async initialize(): Promise<void> {
    if (!this.hasCredentials()) {
      logError(`[${this.id}] No access token configured`);
      return;
    }

    if (this.isInitialized()) {
      log(`[${this.id}] Already initialized`);
      return;
    }

    this.accessToken = this.getConfig<string>("accessToken") || "";
    this.relayUrl = this.getConfig<string>("relayUrl") || "";

    // Start polling for messages from relay server (if configured)
    if (this.relayUrl) {
      this.startPolling();
    }

    this.setInitialized(true);
    log(`[${this.id}] LINE channel initialized`);
  }

  /**
   * Send a message through LINE
   * @param message - The message content to send
   * @param userId - The target user ID
   */
  async sendMessage(message: string, userId: string): Promise<void> {
    if (!this.isInitialized()) {
      logError(`[${this.id}] Channel not initialized`);
      return;
    }

    const url = `${this.apiBaseUrl}/message/push`;

    const body = {
      to: userId,
      messages: [
        {
          type: "text",
          text: message,
        },
      ],
    };

    try {
      await this.httpClient.post(url, body, {
        headers: {
          "Authorization": `Bearer ${this.accessToken}`,
        },
        timeout: 10000,
      });

      log(`[${this.id}] Message sent to ${userId}`);
    } catch (e) {
      logError(`[${this.id}] Failed to send message:`, e);
    }
  }

  /**
   * Destroy the channel and clean up resources
   */
  async destroy(): Promise<void> {
    this.stopPolling();
    await this.baseDestroy();
    log(`[${this.id}] LINE channel destroyed`);
  }

  /**
   * Check if required credentials are configured
   */
  protected hasCredentials(): boolean {
    return !!this.getConfig<string>("accessToken");
  }

  // ========== Private Methods ==========

  /**
   * Start polling the relay server for messages
   */
  private startPolling(): void {
    if (!this.relayUrl) return;

    // Poll relay server every 5 seconds
    this.pollTimer = (setInterval as any)(
      () => this.pollRelay(),
      5000,
    ) as unknown as number;

    log(`[${this.id}] Relay polling started`);
  }

  /**
   * Stop polling the relay server
   */
  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
      log(`[${this.id}] Relay polling stopped`);
    }
  }

  /**
   * Poll the relay server for incoming messages
   */
  private async pollRelay(): Promise<void> {
    if (!this.relayUrl) return;

    try {
      const url = `${this.relayUrl}/poll?channel=line`;
      const data = await this.httpClient.get<any>(url, {
        timeout: 10000,
      });

      if (data.events && Array.isArray(data.events)) {
        for (const event of data.events) {
          if (event.type === "message" && event.message?.type === "text") {
            const message: ChannelMessage = {
              id: event.message.id || String(Date.now()),
              channelId: event.source.userId || event.source.groupId || event.source.roomId || "line",
              userId: event.source.userId,
              userName: event.source.userId || "LINE User",
              content: event.message.text,
              timestamp: event.timestamp || Date.now(),
            };

            await this.emitMessage(message);

            // If replyToken is available, we can reply directly
            if (event.replyToken) {
              await this.replyToEvent(event.replyToken, this.generateAutoReply(event.message.text));
            }
          }
        }
      }
    } catch (e) {
      // Silently ignore polling errors (relay server might be down)
      log(`[${this.id}] Relay poll error (non-critical):`, e);
    }
  }

  /**
   * Generate a simple auto-reply
   * In production, this would call the AgentEngine
   */
  private generateAutoReply(userMessage: string): string {
    return `收到你的消息: "${userMessage}"`;
  }

  /**
   * Reply to a specific event using replyToken
   */
  private async replyToEvent(replyToken: string, message: string): Promise<void> {
    if (!this.isInitialized()) return;

    const url = `${this.apiBaseUrl}/message/reply`;

    const body = {
      replyToken,
      messages: [
        {
          type: "text",
          text: message,
        },
      ],
    };

    try {
      await this.httpClient.post(url, body, {
        headers: {
          "Authorization": `Bearer ${this.accessToken}`,
        },
        timeout: 10000,
      });
    } catch (e) {
      logError(`[${this.id}] Failed to reply to event:`, e);
    }
  }

  /**
   * Send message to multiple users
   */
  async multicast(message: string, userIds: string[]): Promise<void> {
    if (!this.isInitialized()) {
      logError(`[${this.id}] Channel not initialized`);
      return;
    }

    if (userIds.length === 0) {
      logError(`[${this.id}] No user IDs provided for multicast`);
      return;
    }

    if (userIds.length > 150) {
      logError(`[${this.id}] LINE multicast limit is 150 users per request`);
      return;
    }

    const url = `${this.apiBaseUrl}/message/multicast`;

    const body = {
      to: userIds,
      messages: [
        {
          type: "text",
          text: message,
        },
      ],
    };

    try {
      await this.httpClient.post(url, body, {
        headers: {
          "Authorization": `Bearer ${this.accessToken}`,
        },
        timeout: 10000,
      });

      log(`[${this.id}] Multicast sent to ${userIds.length} users`);
    } catch (e) {
      logError(`[${this.id}] Failed to send multicast:`, e);
    }
  }

  /**
   * Broadcast message to all followers (requires special permission)
   */
  async broadcast(message: string): Promise<void> {
    if (!this.isInitialized()) {
      logError(`[${this.id}] Channel not initialized`);
      return;
    }

    const url = `${this.apiBaseUrl}/message/broadcast`;

    const body = {
      messages: [
        {
          type: "text",
          text: message,
        },
      ],
    };

    try {
      await this.httpClient.post(url, body, {
        headers: {
          "Authorization": `Bearer ${this.accessToken}`,
        },
        timeout: 10000,
      });

      log(`[${this.id}] Broadcast sent`);
    } catch (e) {
      logError(`[${this.id}] Failed to send broadcast:`, e);
    }
  }

  /**
   * Send rich message with quick replies
   */
  async sendMessageWithQuickReplies(
    message: string,
    userId: string,
    quickReplies: Array<{ label: string; text: string; data?: string }>
  ): Promise<void> {
    if (!this.isInitialized()) {
      logError(`[${this.id}] Channel not initialized`);
      return;
    }

    const url = `${this.apiBaseUrl}/message/push`;

    const items = quickReplies.map((qr, index) => ({
      type: "action",
      action: {
        type: "message",
        label: qr.label,
        text: qr.text,
        data: qr.data || `qr_${index}`,
      },
    }));

    const body = {
      to: userId,
      messages: [
        {
          type: "text",
          text: message,
          quickReply: {
            items,
          },
        },
      ],
    };

    try {
      await this.httpClient.post(url, body, {
        headers: {
          "Authorization": `Bearer ${this.accessToken}`,
        },
        timeout: 10000,
      });

      log(`[${this.id}] Message with quick replies sent to ${userId}`);
    } catch (e) {
      logError(`[${this.id}] Failed to send message with quick replies:`, e);
    }
  }
}

export default LINEChannel;
