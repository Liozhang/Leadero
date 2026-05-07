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
import { getString } from "../../../utils/locale";

interface LINEMessage {
  type: string;
  text: string;
}

interface LINEResponse {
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

  async initialize(): Promise<void> {
    if (!this.hasCredentials()) {
      return;
    }

    if (this.isInitialized()) {
      return;
    }

    this.accessToken = this.getConfig<string>("accessToken") || "";
    this.relayUrl = this.getConfig<string>("relayUrl") || "";

    // Start polling for messages from relay server (if configured)
    if (this.relayUrl) {
      this.startPolling();
    }

    this.setInitialized(true);
  }

  /**
   * Send a message through LINE
   * @param message - The message content to send
   * @param userId - The target user ID
   */
  async sendMessage(message: string, userId: string): Promise<void> {
    if (!this.isInitialized()) {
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

    } catch (e) {
      Zotero.debug("[Leadero] LINE sendMessage error: " + e);
    }
  }

  async destroy(): Promise<void> {
    this.stopPolling();
    await this.baseDestroy();
  }

  protected hasCredentials(): boolean {
    return !!this.getConfig<string>("accessToken");
  }

  // ========== Private Methods ==========

  private startPolling(): void {
    if (!this.relayUrl) return;

    // Poll relay server every 5 seconds
    this.pollTimer = (setInterval as any)(
      () => this.pollRelay(),
      5000,
    ) as unknown as number;

  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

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
      Zotero.debug("[Leadero] LINE pollRelay error: " + e);
    }
  }

  /**
   * Generate a simple auto-reply
   * In production, this would call the AgentEngine
   */
  private generateAutoReply(userMessage: string): string {
    return getString("line-auto-reply", { args: { message: userMessage } });
  }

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
      Zotero.debug("[Leadero] LINE replyToEvent error: " + e);
    }
  }

  async multicast(message: string, userIds: string[]): Promise<void> {
    if (!this.isInitialized()) {
      return;
    }

    if (userIds.length === 0) {
      return;
    }

    if (userIds.length > 150) {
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

    } catch (e) {
      Zotero.debug("[Leadero] LINE multicast error: " + e);
    }
  }

  /**
   * Broadcast message to all followers (requires special permission)
   */
  async broadcast(message: string): Promise<void> {
    if (!this.isInitialized()) {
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

    } catch (e) {
      Zotero.debug("[Leadero] LINE broadcast error: " + e);
    }
  }

  async sendMessageWithQuickReplies(
    message: string,
    userId: string,
    quickReplies: Array<{ label: string; text: string; data?: string }>
  ): Promise<void> {
    if (!this.isInitialized()) {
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

    } catch (e) {
      Zotero.debug("[Leadero] LINE sendMessageWithQuickReplies error: " + e);
    }
  }
}

export default LINEChannel;
