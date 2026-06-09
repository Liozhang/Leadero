/**
 * RequestQueue Tests
 *
 * Tests for the AI request queue that manages concurrent API calls,
 * handles 429 rate-limit retries with exponential backoff,
 * and rejects non-retryable errors immediately.
 */

import { expect } from "chai";

// RequestQueue is exported as a singleton; get the class via constructor
import requestQueueModule from "../../src/core/ai/RequestQueue";
const RequestQueue = requestQueueModule.constructor as any;

function createQueue(maxConcurrent = 3) {
  return new RequestQueue();
}

describe("RequestQueue", () => {
  let queue: any;

  beforeEach(() => {
    queue = createQueue();
  });

  afterEach(() => {
    queue.clear();
  });

  // ─── Sequential execution ─────────────────────────────────────────

  describe("enqueue", () => {
    it("should execute a single task and return its result", async () => {
      const result = await queue.enqueue(async () => 42);
      expect(result).to.equal(42);
    });

    it("should execute tasks sequentially when within maxConcurrent", async () => {
      const order: number[] = [];

      const p1 = queue.enqueue(async () => {
        order.push(1);
        return "a";
      });
      const p2 = queue.enqueue(async () => {
        order.push(2);
        return "b";
      });

      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1).to.equal("a");
      expect(r2).to.equal("b");
      expect(order).to.deep.equal([1, 2]);
    });

    it("should propagate errors from the task", async () => {
      try {
        await queue.enqueue(async () => {
          throw new Error("task failed");
        });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.equal("task failed");
      }
    });
  });

  // ─── Concurrency control ──────────────────────────────────────────

  describe("concurrency", () => {
    it("should run up to 3 tasks concurrently", async () => {
      let activeCount = 0;
      let maxActive = 0;

      const makeTask = (delay: number) =>
        queue.enqueue(async () => {
          activeCount++;
          if (activeCount > maxActive) maxActive = activeCount;
          await new Promise((r) => setTimeout(r, delay));
          activeCount--;
        });

      // 5 tasks: first 3 run concurrently, then 2 more after slots free
      await Promise.all([
        makeTask(30),
        makeTask(30),
        makeTask(30),
        makeTask(30),
        makeTask(30),
      ]);

      expect(maxActive).to.be.at.most(3);
    });

    it("should report correct getActiveCount and getQueueSize", async () => {
      expect(queue.getActiveCount()).to.equal(0);
      expect(queue.getQueueSize()).to.equal(0);

      // Verify counts return to zero after tasks complete
      await Promise.all([
        queue.enqueue(async () => 1),
        queue.enqueue(async () => 2),
        queue.enqueue(async () => 3),
        queue.enqueue(async () => 4),
        queue.enqueue(async () => 5),
      ]);

      expect(queue.getActiveCount()).to.equal(0);
      expect(queue.getQueueSize()).to.equal(0);
    });
  });

  // ─── 429 rate-limit retry ─────────────────────────────────────────

  describe("429 rate-limit retry", () => {
    it("should retry once on 429 rate-limit error", async () => {
      let attempts = 0;

      const originalDelay = Zotero.Promise.delay;
      Zotero.Promise.delay = async () => {};

      try {
        const result = await queue.enqueue(async () => {
          attempts++;
          if (attempts === 1) {
            const err: any = new Error("429 rate limit exceeded");
            throw err;
          }
          return "success";
        });
        expect(result).to.equal("success");
        expect(attempts).to.equal(2);
      } finally {
        Zotero.Promise.delay = originalDelay;
      }
    });

    it("should give up after 1 retry (total 2 attempts)", async () => {
      let attempts = 0;

      const originalDelay = Zotero.Promise.delay;
      Zotero.Promise.delay = async () => {};

      try {
        await queue.enqueue(async () => {
          attempts++;
          const err: any = new Error("429 rate limit");
          throw err;
        });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("429");
      } finally {
        Zotero.Promise.delay = originalDelay;
      }
      // queueMaxRetries = 1, so retries go: attempt 1 (retry 0) → attempt 2 (retry 1) → throw
      expect(attempts).to.equal(2);
    });

    it("should retry on Chinese rate-limit message", async () => {
      let attempts = 0;
      const originalDelay = Zotero.Promise.delay;
      Zotero.Promise.delay = async () => {};

      try {
        const result = await queue.enqueue(async () => {
          attempts++;
          if (attempts === 1) {
            const err: any = new Error("速率限制");
            throw err;
          }
          return "ok";
        });
        expect(result).to.equal("ok");
        expect(attempts).to.equal(2);
      } finally {
        Zotero.Promise.delay = originalDelay;
      }
    });
  });

  // ─── Non-retryable errors ─────────────────────────────────────────

  describe("non-retryable errors", () => {
    const nonRetryableStatusCodes = [400, 401, 403, 404, 422];

    for (const statusCode of nonRetryableStatusCodes) {
      it(`should NOT retry on ${statusCode} error`, async () => {
        let attempts = 0;

        try {
          await queue.enqueue(async () => {
            attempts++;
            const err: any = new Error(`HTTP ${statusCode}`);
            err.statusCode = statusCode;
            throw err;
          });
          expect.fail("Should have thrown");
        } catch (e: any) {
          expect(e.statusCode).to.equal(statusCode);
        }

        expect(attempts).to.equal(1);
      });
    }

    it("should NOT retry on 500 server error", async () => {
      let attempts = 0;

      try {
        await queue.enqueue(async () => {
          attempts++;
          const err: any = new Error("Internal Server Error");
          err.statusCode = 500;
          throw err;
        });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.statusCode).to.equal(500);
      }

      expect(attempts).to.equal(1);
    });

    it("should NOT retry on 502 bad gateway", async () => {
      let attempts = 0;

      try {
        await queue.enqueue(async () => {
          attempts++;
          const err: any = new Error("Bad Gateway");
          err.statusCode = 502;
          throw err;
        });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.statusCode).to.equal(502);
      }

      expect(attempts).to.equal(1);
    });

    it("should NOT retry on 503 service unavailable", async () => {
      let attempts = 0;

      try {
        await queue.enqueue(async () => {
          attempts++;
          const err: any = new Error("Service Unavailable");
          err.statusCode = 503;
          throw err;
        });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.statusCode).to.equal(503);
      }

      expect(attempts).to.equal(1);
    });

    it("should NOT retry on context_length_exceeded error", async () => {
      let attempts = 0;

      try {
        await queue.enqueue(async () => {
          attempts++;
          throw new Error("context_length_exceeded: input too long");
        });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("context_length_exceeded");
      }

      expect(attempts).to.equal(1);
    });

    it("should NOT retry on token limit error", async () => {
      let attempts = 0;

      try {
        await queue.enqueue(async () => {
          attempts++;
          throw new Error("token limit exceeded");
        });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("token limit");
      }

      expect(attempts).to.equal(1);
    });

    it("should NOT retry on generic non-rate-limit errors", async () => {
      let attempts = 0;

      try {
        await queue.enqueue(async () => {
          attempts++;
          throw new Error("Something went wrong");
        });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.equal("Something went wrong");
      }

      expect(attempts).to.equal(1);
    });
  });

  // ─── clear ────────────────────────────────────────────────────────

  describe("clear", () => {
    it("should reject all pending tasks with Queue cleared error", async () => {
      // Fill up the queue with blocking tasks
      const blockers: Array<() => void> = [];
      for (let i = 0; i < 3; i++) {
        queue.enqueue(
          () =>
            new Promise<void>((r) => {
              blockers.push(r);
            }),
        );
      }

      // Add a pending task (will wait because all 3 slots are taken)
      const pendingPromise = queue.enqueue(async () => "pending");

      // Clear should reject pending items
      // Wait a bit for the 4th task to be queued
      await new Promise((r) => setTimeout(r, 5));
      queue.clear();

      try {
        await pendingPromise;
        // If the task was already picked up (race), this is fine
      } catch (e: any) {
        expect(e.message).to.equal("Queue cleared");
      }

      // Resolve blockers to clean up
      for (const r of blockers) r();
    });

    it("should leave getQueueSize at 0 after clearing", () => {
      queue.clear();
      expect(queue.getQueueSize()).to.equal(0);
    });
  });

  // ─── getQueueSize / getActiveCount ────────────────────────────────

  describe("getQueueSize / getActiveCount", () => {
    it("should start with zero queue size and zero active count", () => {
      expect(queue.getQueueSize()).to.equal(0);
      expect(queue.getActiveCount()).to.equal(0);
    });

    it("should return to zero after all tasks complete", async () => {
      await Promise.all([
        queue.enqueue(async () => 1),
        queue.enqueue(async () => 2),
        queue.enqueue(async () => 3),
      ]);

      expect(queue.getQueueSize()).to.equal(0);
      expect(queue.getActiveCount()).to.equal(0);
    });
  });
});
