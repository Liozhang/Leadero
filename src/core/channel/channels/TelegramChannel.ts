import type { IChannel, ChannelMessage, ChannelType } from "../../../types/channel";
import { log, logError } from "../../../utils/logger";
import { getPref } from "../../../utils/prefs";

/**
 * Telegram Bot channel using long polling (getUpdates).
 * Long polling is outbound, so no need to expose an HTTP server.
 */
export class TelegramChannel implements IChannel {
  readonly id: ChannelType = "telegram";
  readonly name = "Telegram";
  private lastUpdateId = 0;
  private pollTimer: number | null = null;
  private messageCallback: ((msg: ChannelMessage) => Promise<void>) | null = null;
  private initialized = false;

  async initialize(): Promise<void> {
    const botToken = getPref("channel.telegram.botToken");
    if (!botToken) {
      logError("Telegram bot token not configured");
      return;
    }

    this.initialized = true;

    // Start long polling
    this.startPolling();
    log("TelegramChannel initialized, polling started");
  }

  private async startPolling(): Promise<void> {
    if (!this.initialized) return;

    try {
      await this.pollUpdates();
    } catch (e) {
      logError("Telegram poll error:", e);
    }

    // Poll every 3 seconds
    this.pollTimer = (setInterval as any)(
      () => this.pollUpdates(),
      3000,
    ) as unknown as number;
  }

  private async pollUpdates(): Promise<void> {
    const botToken = getPref("channel.telegram.botToken");
    if (!botToken) return;

    const url = `https://api.telegram.org/bot${botToken}/getUpdates`;
    const params = `offset=${this.lastUpdateId + 1}&timeout=10&allowed_updates=["message"]`;

    try {
      const response = await Zotero.HTTP.request("GET", `${url}?${params}`, {
        responseType: "json",
        timeout: 15000,
      });

      const data = response.response as any;

      if (data.ok && data.result) {
        for (const update of data.result) {
          this.lastUpdateId = Math.max(this.lastUpdateId, update.update_id);

          if (update.message?.text && this.messageCallback) {
            const msg: ChannelMessage = {
              id: String(update.update_id),
              channelId: String(update.message.chat.id),
              userId: String(update.message.from?.id || ""),
              userName: update.message.from?.username || update.message.from?.first_name || "Unknown",
              content: update.message.text,
              timestamp: update.message.date * 1000,
            };

            await this.messageCallback(msg);
          }
        }
      }
    } catch (e) {
      logError("Telegram getUpdates failed:", e);
    }
  }

  async sendMessage(message: string, chatId: string): Promise<void> {
    const botToken = getPref("channel.telegram.botToken");
    if (!botToken) return;

    const url = `https://api.telegram.org/bot${botToken}/sendMessage`;

    try {
      await Zotero.HTTP.request("POST", url, {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: "Markdown",
        }),
        responseType: "json",
        timeout: 10000,
      });
    } catch (e) {
      logError("Telegram sendMessage failed:", e);
    }
  }

  onMessage(callback: (message: ChannelMessage) => Promise<void>): void {
    this.messageCallback = callback;
  }

  async destroy(): Promise<void> {
    this.initialized = false;
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.messageCallback = null;
  }

  isEnabled(): boolean {
    return (
      (getPref("channel.telegram.enabled") as boolean) &&
      !!getPref("channel.telegram.botToken")
    );
  }
}
