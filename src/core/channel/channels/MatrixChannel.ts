/**
 * Matrix Channel Implementation
 *
 * Matrix is an open network for secure, decentralized communication.
 * Uses the Matrix Client-Server API.
 *
 * Setup:
 * 1. Create a Matrix account for your bot
 * 2. Get the access token (from Element or via m.login)
 * 3. Configure the homeserver URL and access token
 */

import type { ChannelMessage, ChannelType } from "../../../types/channel";
import { HTTPPollingChannel } from "./HTTPPollingChannel";
import { HTTPClient } from "../utils/HTTPClient";

interface MatrixEvent {
  event_id: string;
  room_id: string;
  sender: string;
  type: string;
  content: {
    body?: string;
    msgtype?: string;
  };
  origin_server_ts: number;
}

interface MatrixSyncResponse {
  next_batch: string;
  rooms: {
    join: Record<string, {
      timeline: {
        events: MatrixEvent[];
      };
    }>;
  };
}

export class MatrixChannel extends HTTPPollingChannel {
  readonly id: ChannelType = "matrix";
  readonly name = "Matrix";

  private httpClient: HTTPClient;
  private baseUrl = "";
  private accessToken = "";

  constructor() {
    super();
    this.httpClient = new HTTPClient(5); // 5 requests per second for Matrix
  }

  protected hasCredentials(): boolean {
    this.baseUrl = this.getConfig<string>("homeserver") || "https://matrix.org";
    this.accessToken = this.getConfig<string>("accessToken") || "";
    return !!this.accessToken;
  }

  protected getPollInterval(): number {
    return 5000; // Poll every 5 seconds
  }

  protected async pollOnce(): Promise<void> {
    const syncId = this.getSyncId();
    const sinceParam = syncId ? `&since=${syncId}` : "";
    const url = `${this.baseUrl}/_matrix/client/r0/sync?${sinceParam ? sinceParam.slice(1) + '&' : ''}timeout=30000`;

    const data = await this.httpClient.get<MatrixSyncResponse>(url, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
      timeout: 35000,
    });

    this.updateSyncId(data.next_batch);

    // Process messages from sync response
    await this.processSyncResponse(data);
  }

  private async processSyncResponse(data: MatrixSyncResponse): Promise<void> {
    if (!data.rooms?.join) return;

    for (const [roomId, roomData] of Object.entries(data.rooms.join)) {
      for (const event of roomData.timeline.events) {
        if (event.type === "m.room.message" &&
            event.content?.msgtype === "m.text" &&
            event.content.body &&
            !this.isOwnMessage(event.sender)) {

          const msg: ChannelMessage = {
            id: event.event_id,
            channelId: roomId,
            userId: event.sender,
            userName: this.extractUsername(event.sender),
            content: event.content.body,
            timestamp: event.origin_server_ts,
          };

          await this.emitMessage(msg);
        }
      }
    }
  }

  private isOwnMessage(sender: string): boolean {
    // Simple check - in production, store the bot's user ID during login
    // For now, assume messages from @bot: are our own
    return sender.includes(":bot:") || sender.includes(this.userIdFromToken());
  }

  private userIdFromToken(): string {
    // Extract user ID from access token or store during login
    // For now, return a placeholder that won't match real users
    return "@bot:server";
  }

  private extractUsername(sender: string): string {
    // Extract display name from MXID (e.g., "@user:server.com" -> "user")
    const parts = sender.split(":");
    if (parts.length > 0) {
      const localpart = parts[0];
      return localpart.startsWith("@") ? localpart.slice(1) : localpart;
    }
    return sender;
  }

  protected async sendHTTPMessage(message: string, roomId: string): Promise<void> {
    const url = `${this.baseUrl}/_matrix/client/r0/rooms/${encodeURIComponent(roomId)}/send/m.room.message/${Date.now()}`;

    const content = {
      msgtype: "m.text",
      body: message,
    };

    await this.httpClient.put(url, content, {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.accessToken}`,
      },
      timeout: 10000,
    });
  }
}

export default MatrixChannel;
