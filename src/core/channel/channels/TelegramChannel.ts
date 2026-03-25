import type { ChannelMessage, ChannelType } from "../../../types/channel";
import { HTTPPollingChannel } from "./HTTPPollingChannel";
import { HTTPClient } from "../utils/HTTPClient";
import { getPref } from "../../../utils/prefs";

/**
 * Telegram Bot channel using long polling (getUpdates).
 * Long polling is outbound, so no need to expose an HTTP server.
 */
export class TelegramChannel extends HTTPPollingChannel {
  readonly id: ChannelType = "telegram";
  readonly name = "Telegram";

  private httpClient = new HTTPClient(30); // Telegram allows 30 requests/sec

  // ========== HTTPPollingChannel Implementation ==========

  /**
   * Poll interval: 3 seconds
   */
  protected getPollInterval(): number {
    return 3000;
  }

  /**
   * Fetch updates via Telegram getUpdates API
   */
  protected async pollOnce(): Promise<void> {
    const botToken = getPref("channel.telegram.botToken");
    if (!botToken) return;

    const lastUpdateId = this.getSyncId();
    const offset = lastUpdateId ? parseInt(lastUpdateId) + 1 : 0;

    const url = `https://api.telegram.org/bot${botToken}/getUpdates`;
    const params = `offset=${offset}&timeout=10&allowed_updates=["message"]`;

    const data = await this.httpClient.get<any>(`${url}?${params}`, {
      timeout: 15000,
    });

    if (!data.ok || !data.result) {
      return;
    }

    for (const update of data.result) {
      const updateId = String(update.update_id);
      this.updateSyncId(updateId);

      if (update.message?.text) {
        const msg: ChannelMessage = {
          id: updateId,
          channelId: String(update.message.chat.id),
          userId: String(update.message.from?.id || ""),
          userName: update.message.from?.username || update.message.from?.first_name || "Unknown",
          content: update.message.text,
          timestamp: update.message.date * 1000,
        };

        await this.emitMessage(msg);
      }
    }
  }

  /**
   * Send message via Telegram sendMessage API
   */
  protected async sendHTTPMessage(message: string, chatId: string): Promise<void> {
    const botToken = getPref("channel.telegram.botToken");
    if (!botToken) return;

    const url = `https://api.telegram.org/bot${botToken}/sendMessage`;

    await this.httpClient.post(url, {
      chat_id: chatId,
      text: message,
      parse_mode: "Markdown",
    }, {
      timeout: 10000,
    });
  }

  /**
   * Check if Telegram bot token is configured
   */
  protected hasCredentials(): boolean {
    return !!getPref("channel.telegram.botToken");
  }
}
