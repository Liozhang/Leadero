
import { getPref } from "../../utils/prefs";

interface QueueItem {
  id: string;
  execute: () => Promise<any>;
  resolve: (value: any) => void;
  reject: (reason: any) => void;
  retries: number;
  createdAt: number;
}

class RequestQueue {
  private queue: QueueItem[] = [];
  private activeCount = 0;
  private maxConcurrent = 3;
  private maxRetries = 3;
  private processing = false;

  constructor() {
    this.maxConcurrent = 3;
  }

  async enqueue<T>(execute: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const item: QueueItem = {
        id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        execute,
        resolve: resolve as (value: any) => void,
        reject,
        retries: 0,
        createdAt: Date.now(),
      };
      this.queue.push(item);
      this.process();
    });
  }

  private async process() {
    if (this.processing) return;
    this.processing = true;

    while (this.queue.length > 0 && this.activeCount < this.maxConcurrent) {
      const item = this.queue.shift();
      if (!item) break;

      this.activeCount++;

      // Execute with retry (don't await to allow concurrent processing)
      this.executeWithRetry(item)
        .then((result) => item.resolve(result))
        .catch((error) => item.reject(error))
        .finally(() => {
          this.activeCount--;
          this.process(); // Continue processing
        });
    }

    this.processing = false;
  }

  private async executeWithRetry(item: QueueItem): Promise<any> {
    while (item.retries <= this.maxRetries) {
      try {
        return await item.execute();
      } catch (error: any) {
        item.retries++;
        if (item.retries > this.maxRetries) {
          throw error;
        }

        // Client errors — never retry
        const statusCode = error.statusCode || error.status;
        if ([400, 401, 403, 404, 422].includes(statusCode)) throw error;

        // Context/token limit exceeded — retrying won't help
        const msg = (error.message || "").toLowerCase();
        if (msg.includes("context_length_exceeded") || msg.includes("max.*token") || msg.includes("token limit")) throw error;

        // 429 rate-limit: longer backoff (5s→10s→20s)
        const isRateLimit = msg.includes("429") || msg.includes("rate limit") || msg.includes("速率限制");
        const baseDelay = isRateLimit ? 5000 : 1000;
        const delay = baseDelay * Math.pow(2, item.retries - 1);
        await Zotero.Promise.delay(delay);
      }
    }
  }

  getQueueSize(): number {
    return this.queue.length;
  }

  getActiveCount(): number {
    return this.activeCount;
  }

  clear(): void {
    for (const item of this.queue) {
      item.reject(new Error("Queue cleared"));
    }
    this.queue = [];
  }
}

export default new RequestQueue();
