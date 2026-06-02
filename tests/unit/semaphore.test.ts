/**
 * Semaphore Tests
 *
 * Async concurrency primitive used to limit parallel
 * operations (e.g., embedding generation, API calls).
 */

import { expect } from "chai";
import { Semaphore } from "../../src/utils/Semaphore";

describe("Semaphore", () => {
  it("should allow up to max concurrent acquires", async () => {
    const sem = new Semaphore(3);
    await sem.acquire();
    await sem.acquire();
    await sem.acquire();
    // All 3 should resolve immediately
    sem.release();
    sem.release();
    sem.release();
  });

  it("should queue excess acquires and resolve on release", async () => {
    const sem = new Semaphore(1);
    const order: number[] = [];

    await sem.acquire(); // takes the slot
    const p2 = sem.acquire().then(() => order.push(2));
    const p3 = sem.acquire().then(() => order.push(3));

    // Release in order
    sem.release(); // resolves p2
    await p2;
    expect(order).to.deep.equal([2]);

    sem.release(); // resolves p3
    await p3;
    expect(order).to.deep.equal([2, 3]);

    sem.release(); // clean up
  });

  it("should handle release when no one is waiting (decrement active)", async () => {
    const sem = new Semaphore(2);
    await sem.acquire();
    await sem.acquire();
    sem.release();
    sem.release();
    // Now active = 0, should be able to acquire again
    await sem.acquire();
    sem.release();
  });

  // --- Academic use case: throttling parallel embedding requests ---
  it("should limit parallel API calls to configured max", async () => {
    const sem = new Semaphore(2);
    const executionOrder: number[] = [];

    const tasks = Array.from({ length: 5 }, (_, i) =>
      sem.acquire().then(async () => {
        executionOrder.push(i);
        // Simulate async work
        await new Promise((r) => setTimeout(r, 10));
        sem.release();
      }),
    );

    await Promise.all(tasks);

    // All 5 should have executed
    expect(executionOrder).to.have.length(5);
    // First two should start before any release (0, 1)
    expect(executionOrder.slice(0, 2)).to.include(0);
    expect(executionOrder.slice(0, 2)).to.include(1);
  });

  it("should work with max=1 as a simple mutex", async () => {
    const sem = new Semaphore(1);
    let counter = 0;

    const tasks = Array.from({ length: 10 }, () =>
      sem.acquire().then(async () => {
        const val = counter;
        await new Promise((r) => setTimeout(r, 1));
        counter = val + 1;
        sem.release();
      }),
    );

    await Promise.all(tasks);
    expect(counter).to.equal(10); // No race condition
  });
});
