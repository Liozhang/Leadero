import type { IChannel, ChannelMessage, ChannelType } from "../../../types/channel";
import { log, logError } from "../../../utils/logger";
import { getPref } from "../../../utils/prefs";

/**
 * WeCom/Feishu channel (send-only mode).
 * Zotero cannot receive webhooks (desktop app), so this channel only sends messages.
 * Receiving messages requires a webhook relay service.
 */
export class WeComChannel implements IChannel {
  readonly id: ChannelType = "wecom";
  readonly name = "WeCom/Feishu";
  private initialized = false;

  async initialize(): Promise<void> {
    const webhookUrl = getPref("channel.wecom.webhookUrl");
    if (!webhookUrl) {
      logError("WeCom webhook URL not configured");
      return;
    }
    this.initialized = true;
    log("WeComChannel initialized (send-only mode)");
  }

  async sendMessage(message: string, _chatId: string): Promise<void> {
    const webhookUrl = getPref("channel.wecom.webhookUrl");
    if (!webhookUrl) return;

    try {
      await Zotero.HTTP.request("POST", webhookUrl, {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          msgtype: "text",
          text: { content: message },
        }),
        responseType: "json",
        timeout: 10000,
      });
    } catch (e) {
      logError("WeCom sendMessage failed:", e);
    }
  }

  onMessage(_callback: (message: ChannelMessage) => Promise<void>): void {
    // WeCom receiving requires external relay - not supported in send-only mode
    log("WeCom channel is in send-only mode. Receiving requires a webhook relay service.");
  }

  async destroy(): Promise<void> {
    this.initialized = false;
  }

  isEnabled(): boolean {
    return (
      (getPref("channel.wecom.enabled") as boolean) &&
      !!getPref("channel.wecom.webhookUrl")
    );
  }
}
