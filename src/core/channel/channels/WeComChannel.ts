import { BaseChannel } from "./BaseChannel";
import { HTTPClient } from "../utils/HTTPClient";
import { log } from "../../../utils/logger";

/**
 * WeCom/Feishu channel (webhook send-only).
 *
 * Uses WeCom/Feishu webhook bot to send messages.
 * Cannot receive messages (Zotero desktop app limitation).
 */
export class WeComChannel extends BaseChannel {
  readonly id = "wecom";
  readonly name = "WeCom/Feishu";

  private httpClient: HTTPClient;

  constructor() {
    super();
    // WeCom has generous rate limits (webhook bot)
    this.httpClient = new HTTPClient(20); // 20 requests per second
  }

  async initialize(): Promise<void> {
    if (!this.hasCredentials()) {
      log("WeCom webhook URL not configured");
      return;
    }

    this.setInitialized(true);
    log("WeComChannel initialized (send-only mode)");
  }

  async sendMessage(message: string, _chatId: string): Promise<void> {
    const webhookUrl = this.getConfig<string>("webhookUrl");
    if (!webhookUrl) return;

    await this.httpClient.post(webhookUrl, {
      msgtype: "text",
      text: { content: message },
    });
  }

  async destroy(): Promise<void> {
    await this.baseDestroy();
  }

  protected hasCredentials(): boolean {
    return !!this.getConfig<string>("webhookUrl");
  }
}
