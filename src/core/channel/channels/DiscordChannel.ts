import type { IChannel, ChannelMessage, ChannelType } from "../../../types/channel";
import { log, logError } from "../../../utils/logger";
import { getPref } from "../../../utils/prefs";

/**
 * Discord channel using WebSocket Gateway.
 * Firefox 140 ESR (Zotero 8) should support WebSocket API.
 */
export class DiscordChannel implements IChannel {
  readonly id: ChannelType = "discord";
  readonly name = "Discord";
  private ws: WebSocket | null = null;
  private messageCallback: ((msg: ChannelMessage) => Promise<void>) | null = null;
  private heartbeatTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private sequence: number | null = null;
  private sessionId: string | null = null;
  private initialized = false;
  private resumeUrl: string | null = null;

  async initialize(): Promise<void> {
    const botToken = getPref("channel.discord.botToken");
    if (!botToken) {
      logError("Discord bot token not configured");
      return;
    }

    this.initialized = true;
    await this.connectGateway(botToken);
    log("DiscordChannel initialized");
  }

  private async connectGateway(botToken: string): Promise<void> {
    try {
      // Get gateway URL
      const response = await Zotero.HTTP.request(
        "GET",
        "https://discord.com/api/v10/gateway",
        {
          responseType: "json",
          timeout: 10000,
        },
      );

      const data = response.response as any;
      const gatewayUrl = data.url || "wss://gateway.discord.gg";
      const wsUrl = `${gatewayUrl}?v=10&encoding=json`;

      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        log("Discord WebSocket connected");
      };

      this.ws.onmessage = async (event: any) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data);
          await this.handlePayload(payload, botToken);
        } catch (e) {
          logError("Discord WebSocket message parse error:", e);
        }
      };

      this.ws.onerror = (e) => {
        logError("Discord WebSocket error:", e);
      };

      this.ws.onclose = () => {
        log("Discord WebSocket closed");
        // Auto-reconnect after 5s
        if (this.initialized) {
          this.reconnectTimer = setTimeout(() => {
            if (this.initialized) {
              this.connectGateway(botToken);
            }
          }, 5000) as unknown as number;
        }
      };
    } catch (e) {
      logError("Discord gateway connection failed:", e);
    }
  }

  private async handlePayload(
    payload: any,
    botToken: string,
  ): Promise<void> {
    const { op, d, t, s } = payload;

    if (s) this.sequence = s;

    switch (op) {
      case 10: // Hello
        this.startHeartbeat(d.heartbeat_interval);
        if (this.resumeUrl && this.sessionId && this.sequence) {
          // Resume
          this.send({ op: 6, d: { token: botToken, session_id: this.sessionId, seq: this.sequence } });
        } else {
          // Identify
          this.send({
            op: 2,
            d: {
              token: botToken,
              intents: 1 << 9, // MESSAGE_CONTENT intent (requires bot verification)
              properties: {
                os: "Zotero",
                browser: "ZoteroClaw",
                device: "ZoteroClaw",
              },
            },
          });
        }
        break;

      case 11: // Heartbeat ACK
        break;

      case 0: // Dispatch
        this.handleDispatch(t, d);
        break;
    }
  }

  private handleDispatch(event: string, data: any): void {
    switch (event) {
      case "READY":
        this.sessionId = data.session_id;
        this.resumeUrl = data.resume_gateway_url;
        log(`Discord bot ready: ${data.user.username}`);
        break;

      case "MESSAGE_CREATE":
        // Ignore bot's own messages
        if (data.author?.bot) return;

        if (this.messageCallback) {
          const msg: ChannelMessage = {
            id: data.id,
            channelId: data.channel_id,
            userId: data.author?.id || "",
            userName: data.author?.username || "Unknown",
            content: data.content,
            timestamp: Date.parse(data.timestamp),
          };
          // Fire and forget - don't block the WebSocket
          this.messageCallback(msg).catch((e) =>
            logError("Discord message handler error:", e),
          );
        }
        break;
    }
  }

  private startHeartbeat(intervalMs: number): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = (setInterval as any)(
      () => this.send({ op: 1, d: this.sequence }),
      intervalMs,
    ) as unknown as number;
  }

  private send(data: any): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    }
  }

  async sendMessage(message: string, channelId: string): Promise<void> {
    const botToken = getPref("channel.discord.botToken");
    if (!botToken) return;

    try {
      await Zotero.HTTP.request(
        "POST",
        `https://discord.com/api/v10/channels/${channelId}/messages`,
        {
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bot ${botToken}`,
          },
          body: JSON.stringify({ content: message }),
          responseType: "json",
          timeout: 10000,
        },
      );
    } catch (e) {
      logError("Discord sendMessage failed:", e);
    }
  }

  onMessage(callback: (message: ChannelMessage) => Promise<void>): void {
    this.messageCallback = callback;
  }

  async destroy(): Promise<void> {
    this.initialized = false;
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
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
      (getPref("channel.discord.enabled") as boolean) &&
      !!getPref("channel.discord.botToken")
    );
  }
}
