/**
 * Unit tests for RateLimiter
 *
 * Covers: token bucket algorithm, tryAcquire, acquire with wait,
 * refill over time, reset, getAvailableTokens.
 * Uses sinon.useFakeTimers() to control Date.now() and setTimeout.
 */

import { expect } from "chai";
import sinon from "sinon";
import { RateLimiter } from "../../src/core/channel/utils/RateLimiter";

describe("RateLimiter", () => {
  let clock: sinon.SinonFakeTimers;

  beforeEach(() => {
    clock = sinon.useFakeTimers();
  });

  afterEach(() => {
    clock.restore();
  });

  describe("constructor", () => {
    it("should initialize with full capacity tokens", () => {
      const limiter = new RateLimiter(5);
      expect(limiter.getAvailableTokens()).to.equal(5);
    });

    it("should initialize with capacity 1", () => {
      const limiter = new RateLimiter(1);
      expect(limiter.getAvailableTokens()).to.equal(1);
    });
  });

  describe("tryAcquire", () => {
    it("should acquire token when available", () => {
      const limiter = new RateLimiter(5);
      expect(limiter.tryAcquire()).to.be.true;
      expect(limiter.getAvailableTokens()).to.equal(4);
    });

    it("should fail when no tokens available", () => {
      const limiter = new RateLimiter(1);
      limiter.tryAcquire(); // consume the only token
      expect(limiter.tryAcquire()).to.be.false;
    });

    it("should consume all tokens", () => {
      const limiter = new RateLimiter(3);
      expect(limiter.tryAcquire()).to.be.true;
      expect(limiter.tryAcquire()).to.be.true;
      expect(limiter.tryAcquire()).to.be.true;
      expect(limiter.tryAcquire()).to.be.false;
    });
  });

  describe("acquire", () => {
    it("should acquire immediately when tokens available", async () => {
      const limiter = new RateLimiter(5);
      const promise = limiter.acquire();
      // No waiting needed — promise should resolve synchronously-ish
      // Advance clock minimally to let microtasks run
      await clock.tickAsync(0);
      await promise;
      expect(limiter.getAvailableTokens()).to.equal(4);
    });

    it("should wait and then acquire when tokens refill", async () => {
      // 1 request per second = capacity 1, refillRate 0.001/ms
      const limiter = new RateLimiter(1);
      limiter.tryAcquire(); // drain the bucket

      const promise = limiter.acquire();
      // Refill should happen within ~1001ms
      await clock.tickAsync(1100);
      await promise;
      expect(limiter.getAvailableTokens()).to.be.at.least(0);
    });

    it("should not allow more than capacity tokens after refill", () => {
      const limiter = new RateLimiter(3);
      clock.tick(5000); // advance 5 seconds
      expect(limiter.getAvailableTokens()).to.equal(3); // capped at capacity
    });
  });

  describe("getAvailableTokens", () => {
    it("should reflect refill over time", () => {
      // 10 req/s = capacity 10, refillRate 0.01/ms
      const limiter = new RateLimiter(10);
      limiter.tryAcquire(); // 9 remaining

      clock.tick(100); // 100ms → should add 1 token
      expect(limiter.getAvailableTokens()).to.equal(10); // capped
    });

    it("should return 0 when fully drained", () => {
      const limiter = new RateLimiter(2);
      limiter.tryAcquire();
      limiter.tryAcquire();
      expect(limiter.getAvailableTokens()).to.equal(0);
    });
  });

  describe("reset", () => {
    it("should restore tokens to full capacity", () => {
      const limiter = new RateLimiter(5);
      limiter.tryAcquire();
      limiter.tryAcquire();
      limiter.tryAcquire();
      expect(limiter.getAvailableTokens()).to.equal(2);

      limiter.reset();
      expect(limiter.getAvailableTokens()).to.equal(5);
    });

    it("should allow immediate acquire after reset", () => {
      const limiter = new RateLimiter(1);
      limiter.tryAcquire();
      limiter.reset();
      expect(limiter.tryAcquire()).to.be.true;
    });
  });

  describe("refill timing", () => {
    it("should refill tokens proportionally to elapsed time", () => {
      // 2 req/s = capacity 2, refillRate 0.002/ms
      const limiter = new RateLimiter(2);
      limiter.tryAcquire(); // 1 remaining

      clock.tick(500); // 500ms → 0.002 * 500 = 1.0 token added
      expect(limiter.getAvailableTokens()).to.equal(2); // 1 + 1 = 2 (capped)
    });

    it("should not over-refill beyond capacity", () => {
      const limiter = new RateLimiter(5);
      clock.tick(60000); // 1 minute — huge refill
      expect(limiter.getAvailableTokens()).to.equal(5);
    });
  });
});
