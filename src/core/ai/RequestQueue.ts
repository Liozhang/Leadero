import { log, logError } from "../../utils/logger";
import { getPref } from "../../utils/prefs";
import type { AIStreamChunk } from "../../types/ai";

interface QueueItem {
  id: string;
  execute: () => Promise<any>;
  resolve: (value: any) => void;
  reject: (reason: any) => void;
  retries: number;
  createdAt: number;
}

interface StreamQueueItem {
  id: string;
  execute: () => AsyncIterable<AIStreamChunk>;
  onChunk?: (chunk: AIStreamChunk) => void;
  onError?: (error: Error) => void;
  onComplete?: () => void;
  retries: number;
  createdAt: number;
}

class RequestQueue {
  private queue: QueueItem[] = [];
  private streamQueue: StreamQueueItem[] = [];
  private activeCount = 0;
  private activeStreamCount = 0;
  private maxConcurrent = 3;
  private maxConcurrentStreams = 5; // Allow more concurrent streams
  private maxRetries = 3;
  private processing = false;
  private processingStreams = false;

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

  /**
   * Enqueue a streaming request that doesn't block the queue
   */
  async enqueueStream(
    execute: () => AsyncIterable<AIStreamChunk>,
    callbacks?: {
      onChunk?: (chunk: AIStreamChunk) => void;
      onError?: (error: Error) => void;
      onComplete?: () => void;
    }
  ): Promise<void> {
    const item: StreamQueueItem = {
      id: `stream_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      execute,
      onChunk: callbacks?.onChunk,
      onError: callbacks?.onError,
      onComplete: callbacks?.onComplete,
      retries: 0,
      createdAt: Date.now(),
    };
    this.streamQueue.push(item);
    log(`Stream request queued: ${item.id}, stream queue size: ${this.streamQueue.length}`);
    this.processStreams();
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

      // Execute with retry (don't await to allow concurrent processing)
      this.executeWithRetry(item)
        .then((result) => item.resolve(result))
        .catch((error) => item.reject(error))
        .finally(() => {
          this.activeCount--;
          log(
            `Request finished: ${item.id}, active: ${this.activeCount}`,
          );
          this.process(); // Continue processing
        });
    }

    this.processing = false;
  }

  /**
   * Process streaming requests
   */
  private async processStreams() {
    if (this.processingStreams) return;
    this.processingStreams = true;

    while (
      this.streamQueue.length > 0 &&
      this.activeStreamCount < this.maxConcurrentStreams
    ) {
      const item = this.streamQueue.shift();
      if (!item) break;

      this.activeStreamCount++;
      log(
        `Processing stream: ${item.id}, active streams: ${this.activeStreamCount}`,
      );

      // Execute stream with retry
      this.executeStreamWithRetry(item)
        .finally(() => {
          this.activeStreamCount--;
          log(
            `Stream finished: ${item.id}, active streams: ${this.activeStreamCount}`,
          );
          this.processStreams(); // Continue processing
        });
    }

    this.processingStreams = false;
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

  /**
   * Execute stream with retry
   */
  private async executeStreamWithRetry(item: StreamQueueItem): Promise<void> {
    while (item.retries <= this.maxRetries) {
      try {
        const stream = item.execute();

        for await (const chunk of stream) {
          if (item.onChunk) {
            item.onChunk(chunk);
          }

          // Check if stream is done or errored
          if (chunk.type === "done") {
            if (item.onComplete) {
              item.onComplete();
            }
            return;
          }

          if (chunk.type === "error") {
            throw new Error(chunk.error || "Stream error");
          }
        }

        if (item.onComplete) {
          item.onComplete();
        }
        return; // Success
      } catch (error: any) {
        item.retries++;
        if (item.retries > this.maxRetries) {
          logError(
            `Stream ${item.id} failed after ${this.maxRetries} retries: ${error}`,
          );
          if (item.onError) {
            item.onError(error);
          }
          throw error;
        }

        // Exponential backoff: 1s, 2s, 4s
        const delay = Math.pow(2, item.retries - 1) * 1000;
        log(
          `Stream ${item.id} failed (attempt ${item.retries}/${this.maxRetries}), retrying in ${delay}ms`,
        );
        await Zotero.Promise.delay(delay);
      }
    }
  }

  getQueueSize(): number {
    return this.queue.length;
  }

  getStreamQueueSize(): number {
    return this.streamQueue.length;
  }

  getActiveCount(): number {
    return this.activeCount;
  }

  getActiveStreamCount(): number {
    return this.activeStreamCount;
  }

  clear(): void {
    for (const item of this.queue) {
      item.reject(new Error("Queue cleared"));
    }
    this.queue = [];

    // Notify streams of cancellation
    for (const item of this.streamQueue) {
      if (item.onError) {
        item.onError(new Error("Stream queue cleared"));
      }
    }
    this.streamQueue = [];
  }
}

export default new RequestQueue();
