import type { IChannel, ChannelMessage, ChannelType } from "../../../types/channel";
import { log, logError } from "../../../utils/logger";
import { getPref } from "../../../utils/prefs";

/**
 * Slack channel using Socket Mode WebSocket.
 * Requires a Slack App with Socket Mode enabled.
 */
export class SlackChannel implements IChannel {
  readonly id: ChannelType = "slack";
  readonly name = "Slack";
  private ws: WebSocket | null = null;
  private messageCallback: ((msg: ChannelMessage) => Promise<void>) | null = null;
  private reconnectTimer: number | null = null;
  private initialized = false;

  async initialize(): Promise<void> {
    const botToken = getPref("channel.slack.botToken");
    if (!botToken) {
      logError("Slack bot token not configured");
      return;
    }

    this.initialized = true;
    await this.connectSocketMode(botToken);
    log("SlackChannel initialized");
  }

  private async connectSocketMode(botToken: string): Promise<void> {
    try {
      // Get Socket Mode WebSocket URL
      const appsResponse = await Zotero.HTTP.request(
        "POST",
        "https://slack.com/api/apps.connections.open",
        {
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${botToken}`,
          },
          responseType: "json",
          timeout: 10000,
        },
      );

      const appsData = appsResponse.response as any;
      if (!appsData.ok || !appsData.url) {
        logError("Failed to open Slack Socket Mode:", appsData.error);
        return;
      }

      this.ws = new WebSocket(appsData.url);

      this.ws.onopen = () => {
        log("Slack Socket Mode WebSocket connected");
      };

      this.ws.onmessage = async (event: any) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data);

          if (payload.type === "events_api" && payload.event?.type === "message") {
            const event = payload.event;

            // Ignore bot messages
            if (event.bot_id) return;

            if (this.messageCallback) {
              const msg: ChannelMessage = {
                id: payload.event_id || `${Date.now()}`,
                channelId: event.channel,
                userId: event.user || "",
                userName: event.user || "Unknown",
                content: event.text || "",
                timestamp: event.ts ? parseFloat(event.ts) * 1000 : Date.now(),
              };

              // Acknowledge the event
              this.sendAck(payload.envelope_id);

              this.messageCallback(msg).catch((e) =>
                logError("Slack message handler error:", e),
              );
            }
          } else if (payload.type === "hello") {
            log("Slack Socket Mode hello received");
          }
        } catch (e) {
          logError("Slack WebSocket message parse error:", e);
        }
      };

      this.ws.onerror = (e) => {
        logError("Slack WebSocket error:", e);
      };

      this.ws.onclose = () => {
        log("Slack WebSocket closed");
        if (this.initialized) {
          this.reconnectTimer = setTimeout(() => {
            if (this.initialized) {
              this.connectSocketMode(botToken);
            }
          }, 5000) as unknown as number;
        }
      };
    } catch (e) {
      logError("Slack Socket Mode connection failed:", e);
    }
  }

  private sendAck(envelopeId: string): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ envelope_id: envelopeId }));
    }
  }

  async sendMessage(message: string, channelId: string): Promise<void> {
    const botToken = getPref("channel.slack.botToken");
    if (!botToken) return;

    try {
      await Zotero.HTTP.request(
        "POST",
        "https://slack.com/api/chat.postMessage",
        {
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${botToken}`,
          },
          body: JSON.stringify({
            channel: channelId,
            text: message,
          }),
          responseType: "json",
          timeout: 10000,
        },
      );
    } catch (e) {
      logError("Slack sendMessage failed:", e);
    }
  }

  onMessage(callback: (message: ChannelMessage) => Promise<void>): void {
    this.messageCallback = callback;
  }

  async destroy(): Promise<void> {
    this.initialized = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.messageCallback = null;
  }

  isEnabled(): boolean {
    return (
      (getPref("channel.slack.enabled") as boolean) &&
      !!getPref("channel.slack.botToken")
    );
  }
}
