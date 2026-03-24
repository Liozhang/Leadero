import { log, logError } from "../../utils/logger";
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
      log(`Request queued: ${item.id}, queue size: ${this.queue.length}`);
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
      log(
        `Processing request: ${item.id}, active: ${this.activeCount}`,
      );

      // Execute with retry
      try {
        const result = await this.executeWithRetry(item);
        item.resolve(result);
      } catch (error) {
        item.reject(error);
      } finally {
        this.activeCount--;
        log(
          `Request finished: ${item.id}, active: ${this.activeCount}`,
        );
      }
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
          logError(
            `Request ${item.id} failed after ${this.maxRetries} retries: ${error}`,
          );
          throw error;
        }

        // Exponential backoff: 1s, 2s, 4s
        const delay = Math.pow(2, item.retries - 1) * 1000;
        log(
          `Request ${item.id} failed (attempt ${item.retries}/${this.maxRetries}), retrying in ${delay}ms`,
        );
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
