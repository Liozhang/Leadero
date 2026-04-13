/**
 * DingTalk Channel Implementation
 *
 * DingTalk (钉钉) is a popular enterprise communication platform in China.
 *
 * NOTE: Zotero is a desktop app and cannot receive webhooks directly.
 * This channel supports SENDING messages via DingTalk Bot.
 * To RECEIVE messages, you need to set up a relay server.
 *
 * Setup for SENDING (outbound only):
 * 1. Create a DingTalk group
 * 2. Add a Custom Bot to the group
 * 3. Get the Webhook URL (https://oapi.dingtalk.com/robot/send?access_token=xxx)
 * 4. Optionally add signing key for security
 *
 * Setup for RECEIVING (with relay server):
 * 1. Deploy a relay server that receives DingTalk callbacks
 * 2. Configure the relay server to forward messages to Zotero
 * 3. This channel polls the relay server for incoming messages
 */

import type { ChannelMessage, ChannelType } from "../../../types/channel";
import { HTTPPollingChannel } from "./HTTPPollingChannel";
import { HTTPClient } from "../utils/HTTPClient";

interface DingTalkMessage {
  text: string;
  at?: {
    atMobiles?: string[];
    atUserIds?: string[];
    isAtAll?: boolean;
  };
}

interface DingTalkWebhookResponse {
  errcode: number;
  errmsg: string;
}

export class DingTalkChannel extends HTTPPollingChannel {
  readonly id: ChannelType = "dingtalk";
  readonly name = "DingTalk";

  // ========== HTTP Client ==========
  private httpClient: HTTPClient;

  // ========== DingTalk Configuration ==========
  private webhookUrl = "";
  private secret = "";
  private relayUrl = "";

  constructor() {
    super();
    this.httpClient = new HTTPClient(20); // DingTalk allows 20 req/sec
  }

  // ========== HTTPPollingChannel Implementation ==========

  protected getPollInterval(): number {
    return 5000; // Poll every 5 seconds
  }

  protected async pollOnce(): Promise<void> {
    if (!this.relayUrl) {
      return;
    }

    try {
      const url = `${this.relayUrl}/poll?channel=dingtalk`;
      const data = await this.httpClient.get<any>(url, {
        timeout: 10000,
      });

      if (data.messages && Array.isArray(data.messages)) {
        for (const msg of data.messages) {
          const message: ChannelMessage = {
            id: msg.id || String(Date.now()),
            channelId: msg.chatId || "dingtalk",
            userId: msg.userId || "unknown",
            userName: msg.userName || "DingTalk User",
            content: msg.content,
            timestamp: msg.timestamp || Date.now(),
          };

          await this.emitMessage(message);
        }
      }
    } catch (e) {
      // Silently ignore polling errors (relay server might be down)
    }
  }

  // ========== BaseChannel Implementation ==========

  async initialize(): Promise<void> {
    this.webhookUrl = this.getConfig<string>("webhookUrl") || "";
    this.secret = this.getConfig<string>("secret") || "";
    this.relayUrl = this.getConfig<string>("relayUrl") || "";

    if (!this.hasCredentials()) {
      return;
    }

    if (this.isInitialized()) {
      return;
    }

    try {
      // Only start polling if relay URL is configured
      if (this.relayUrl) {
        await this.pollOnce();
        this.startPolling();
      } else {
      }

      this.setInitialized(true);

    } catch (e) {
      throw e;
    }
  }

  async sendMessage(message: string, chatId: string): Promise<void> {
    if (!this.webhookUrl) {
      return;
    }

    try {
      const timestamp = Date.now();
      const sign = this.generateSignature(timestamp);

      const body: DingTalkMessage = {
        text: message,
      };

      const payload = {
        msgtype: "text",
        text: body,
      };

      // Add signature if secret is configured
      let url = this.webhookUrl;
      if (sign) {
        url += `&timestamp=${timestamp}&sign=${encodeURIComponent(sign)}`;
      }

      await this.httpClient.post<DingTalkWebhookResponse>(url, payload, {
        headers: {
          "Content-Type": "application/json",
        },
        timeout: 10000,
      });

    } catch (e) {
      throw e;
    }
  }

  async destroy(): Promise<void> {
    this.setInitialized(false);
    this.stopPolling();
    await this.baseDestroy();
  }

  protected hasCredentials(): boolean {
    // At least webhook URL OR relay URL must be configured
    return !!(this.webhookUrl || this.relayUrl);
  }


  /**
   * Generate signature for DingTalk webhook (if secret is configured)
   */
  private generateSignature(timestamp: number): string {
    if (!this.secret) return "";

    const crypto = (globalThis as any).crypto;
    if (!crypto || !crypto.subtle) {
      return "";
    }

    try {
      const stringToSign = `${timestamp}\n${this.secret}`;
      const encoder = new TextEncoder();
      const keyData = encoder.encode(this.secret);
      const messageData = encoder.encode(stringToSign);

      // This is a simplified version - actual implementation requires proper HMAC-SHA256
      // In a real implementation, you'd use proper crypto utilities
      return "";
    } catch (e) {
      return "";
    }
  }

  async sendMarkdown(markdown: string, chatId: string, title: string = "Leadero Message"): Promise<void> {
    if (!this.webhookUrl) {
      return;
    }

    try {
      const payload = {
        msgtype: "markdown",
        markdown: {
          title,
          text: markdown,
        },
      };

      await this.httpClient.post<DingTalkWebhookResponse>(this.webhookUrl, payload, {
        headers: {
          "Content-Type": "application/json",
        },
        timeout: 10000,
      });

    } catch (e) {
      throw e;
    }
  }

  async sendLink(
    title: string,
    text: string,
    messageUrl: string,
    picUrl?: string,
    chatId: string = ""
  ): Promise<void> {
    if (!this.webhookUrl) {
      return;
    }

    try {
      const payload = {
        msgtype: "link",
        link: {
          title,
          text,
          messageUrl,
          picUrl,
        },
      };

      await this.httpClient.post<DingTalkWebhookResponse>(this.webhookUrl, payload, {
        headers: {
          "Content-Type": "application/json",
        },
        timeout: 10000,
      });

    } catch (e) {
      throw e;
    }
  }

  async sendActionCard(
    title: string,
    text: string,
    btnOrientation: "0" | "1" = "0",
    btns?: Array<{ title: string; actionURL: string }>,
    chatId: string = ""
  ): Promise<void> {
    if (!this.webhookUrl) {
      return;
    }

    try {
      const payload = {
        msgtype: "actionCard",
        actionCard: {
          title,
          text,
          btnOrientation,
          btns,
        },
      };

      await this.httpClient.post<DingTalkWebhookResponse>(this.webhookUrl, payload, {
        headers: {
          "Content-Type": "application/json",
        },
        timeout: 10000,
      });

    } catch (e) {
      throw e;
    }
  }
}

export default DingTalkChannel;
