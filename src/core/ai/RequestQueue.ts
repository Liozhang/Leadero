
import { isRateLimitError } from '../agent/agentErrors';
import { getSubAgentMaxConcurrent } from '../agent/constants';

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
    while (this.queue.length > 0 && this.activeCount < getSubAgentMaxConcurrent()) {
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
  }

  private async executeWithRetry(item: QueueItem): Promise<any> {
    const queueMaxRetries = 1; // Only retry once here; AgentEngine handles its own retries
    while (item.retries <= queueMaxRetries) {
      try {
        return await item.execute();
      } catch (error: any) {
        item.retries++;
        if (item.retries > queueMaxRetries) {
          throw error;
        }

        // Client errors — never retry
        const statusCode = error.statusCode || error.status;
        if ([400, 401, 403, 404, 422].includes(statusCode)) throw error;

        // Server errors (502/503/500) — let AgentEngine handle retries
        if ([500, 502, 503].includes(statusCode)) throw error;

        // Context/token limit exceeded — retrying won't help
        const msg = (error.message || "").toLowerCase();
        if (msg.includes("context_length_exceeded") || /max[_ ]?token/.test(msg) || msg.includes("token limit")) throw error;

        // Only retry 429 rate-limit errors with backoff
        const isRateLimit = isRateLimitError(msg);
        if (!isRateLimit) throw error;

        const delay = 5000 * Math.pow(2, item.retries - 1);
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

  getMaxConcurrent(): number {
    return getSubAgentMaxConcurrent();
  }

  clear(): void {
    for (const item of this.queue) {
      item.reject(new Error("Queue cleared"));
    }
    this.queue = [];
  }
}

export default new RequestQueue();
