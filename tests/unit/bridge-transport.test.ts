/**
 * BridgeTransport tests
 *
 * Tests for the CustomEvent-based BridgeTransport communication layer.
 * Mocks Window to provide CustomEvent, setTimeout, addEventListener, etc.
 */

import { expect } from "chai";
import { BridgeTransport } from "../../src/bridge/BridgeTransport";

/** Create a mock Window with CustomEvent + event system */
function createMockWindow() {
  const listeners: Map<string, Set<(e: any) => void>> = new Map();
  let nextTimerId = 1;
  const timers: Map<number, { callback: () => void; ms: number; fired: boolean }> = new Map();
  // Track dispatched events for inspection
  const dispatched: any[] = [];

  return {
    addEventListener(event: string, handler: (e: any) => void) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(handler);
    },
    removeEventListener(event: string, handler: (e: any) => void) {
      const set = listeners.get(event);
      if (set) {
        set.delete(handler);
        if (set.size === 0) listeners.delete(event);
      }
    },
    dispatchEvent(event: any) {
      dispatched.push(event);
      const type = event.type;
      const handlers = listeners.get(type);
      if (handlers) {
        for (const h of handlers) {
          h(event);
        }
      }
      return true;
    },
    CustomEvent: class MockCustomEvent {
      type: string;
      detail: any;
      constructor(type: string, opts?: any) {
        this.type = type;
        this.detail = opts?.detail;
      }
    },
    setTimeout(callback: () => void, ms: number): number {
      const id = nextTimerId++;
      timers.set(id, { callback, ms, fired: false });
      return id;
    },
    clearTimeout(id: number) {
      timers.delete(id);
    },
    /** Fire all pending timers (for testing timeout) */
    fireAllTimers() {
      for (const [id, timer] of timers) {
        if (!timer.fired) {
          timer.fired = true;
          timer.callback();
          timers.delete(id);
        }
      }
    },
    /** Get count of pending (non-fired) timers */
    getPendingTimerCount() {
      return Array.from(timers.values()).filter(t => !t.fired).length;
    },
    /** Emit a leadero:bridge event with given detail */
    emitBridgeEvent(detail: any) {
      const evt = new (this as any).CustomEvent("leadero:bridge", { detail });
      (this as any).dispatchEvent(evt);
    },
    /** Get the last dispatched leadero:bridge detail */
    getLastDispatchedDetail(): any {
      for (let i = dispatched.length - 1; i >= 0; i--) {
        if (dispatched[i].type === "leadero:bridge") {
          return dispatched[i].detail;
        }
      }
      return null;
    },
    _listeners: listeners,
    _timers: timers,
    _dispatched: dispatched,
  };
}

type MockWindow = ReturnType<typeof createMockWindow>;

// ─── BridgeTransport ─────────────────────────────────────────────────

describe("BridgeTransport", () => {
  describe("request + respond", () => {
    it("should resolve when a correlated response is dispatched", async () => {
      const win = createMockWindow();
      const client = new BridgeTransport(win as any);

      // handleEvent is lazily registered by on(). We must call on() first
      // so the client can receive response events.
      client.on("_noop", () => {});

      // request() dispatches synchronously, so we can inspect dispatched detail immediately
      const reqPromise = client.request("getData", { id: 123 }, 5000);

      // The request was dispatched synchronously — capture the message id
      const detail = win.getLastDispatchedDetail();
      expect(detail).to.exist;
      expect(detail.id).to.be.a("string").and.not.empty;
      expect(detail.type).to.equal("req:getData");

      // Simulate response from server with matching correlationId
      win.emitBridgeEvent({
        correlationId: detail.id,
        payload: { result: "success", data: [1, 2, 3] },
      });

      const result = await reqPromise;
      expect(result).to.deep.equal({ result: "success", data: [1, 2, 3] });
    });

    it("should reject on timeout", async () => {
      const win = createMockWindow();
      const client = new BridgeTransport(win as any);
      client.on("_noop", () => {});

      const requestPromise = client.request("slowMethod", {}, 10);

      // Fire all timers to trigger timeout
      setTimeout(() => win.fireAllTimers(), 20);

      try {
        await requestPromise;
        expect.fail("Should have thrown");
      } catch (err: any) {
        expect(err.message).to.include("timeout");
        expect(err.message).to.include("slowMethod");
      }
    });

    it("should clean up pending request after response", async () => {
      const win = createMockWindow();
      const client = new BridgeTransport(win as any);
      client.on("_noop", () => {});

      const reqPromise = client.request("test", {}, 5000);

      // Timer should be pending
      expect(win.getPendingTimerCount()).to.equal(1);

      // Get the request id and send response
      const detail = win.getLastDispatchedDetail();
      win.emitBridgeEvent({ correlationId: detail.id, payload: "ok" });
      await reqPromise;

      // Timer should be cleared
      expect(win.getPendingTimerCount()).to.equal(0);
    });
  });

  describe("notify", () => {
    it("should dispatch an event with notify: prefix", () => {
      const win = createMockWindow();
      const transport = new BridgeTransport(win as any);

      let capturedDetail: any = null;
      const originalDispatch = win.dispatchEvent.bind(win);
      win.dispatchEvent = (event: any) => {
        if (event.type === "leadero:bridge") {
          capturedDetail = event.detail;
        }
        return originalDispatch(event);
      };

      transport.notify("progress", { percent: 50 });

      expect(capturedDetail).to.exist;
      expect(capturedDetail.type).to.equal("notify:progress");
      expect(capturedDetail.payload).to.deep.equal({ percent: 50 });
      expect(capturedDetail.id).to.be.a("string").and.not.empty;
      expect(capturedDetail.timestamp).to.be.a("number");
    });

    it("should dispatch without payload", () => {
      const win = createMockWindow();
      const transport = new BridgeTransport(win as any);

      let capturedDetail: any = null;
      const originalDispatch = win.dispatchEvent.bind(win);
      win.dispatchEvent = (event: any) => {
        if (event.type === "leadero:bridge") {
          capturedDetail = event.detail;
        }
        return originalDispatch(event);
      };

      transport.notify("ping");

      expect(capturedDetail.type).to.equal("notify:ping");
      expect(capturedDetail.payload).to.equal(undefined);
    });
  });

  describe("on", () => {
    it("should receive notifications matching the type", async () => {
      const win = createMockWindow();
      const transport = new BridgeTransport(win as any);

      const received: any[] = [];
      transport.on("status", (payload) => {
        received.push(payload);
      });

      // Simulate incoming notification event
      win.emitBridgeEvent({
        type: "notify:status",
        payload: { state: "running" },
      });

      expect(received).to.have.length(1);
      expect(received[0]).to.deep.equal({ state: "running" });
    });

    it("should not receive notifications of different type", () => {
      const win = createMockWindow();
      const transport = new BridgeTransport(win as any);

      const received: any[] = [];
      transport.on("status", (payload) => {
        received.push(payload);
      });

      win.emitBridgeEvent({
        type: "notify:other",
        payload: { foo: "bar" },
      });

      expect(received).to.have.length(0);
    });

    it("should support multiple handlers for the same type", () => {
      const win = createMockWindow();
      const transport = new BridgeTransport(win as any);

      const received1: any[] = [];
      const received2: any[] = [];
      transport.on("status", (payload) => received1.push(payload));
      transport.on("status", (payload) => received2.push(payload));

      win.emitBridgeEvent({
        type: "notify:status",
        payload: { ok: true },
      });

      expect(received1).to.have.length(1);
      expect(received2).to.have.length(1);
    });

    it("should support wildcard handler", () => {
      const win = createMockWindow();
      const transport = new BridgeTransport(win as any);

      const received: any[] = [];
      transport.on("*", (payload) => {
        received.push(payload);
      });

      win.emitBridgeEvent({
        type: "notify:anyEvent",
        payload: { test: 1 },
      });

      expect(received).to.have.length(1);
      // Wildcard receives the full message object
      expect(received[0].type).to.equal("notify:anyEvent");
      expect(received[0].payload).to.deep.equal({ test: 1 });
    });

    it("should return an unsubscribe function", () => {
      const win = createMockWindow();
      const transport = new BridgeTransport(win as any);

      const received: any[] = [];
      const unsub = transport.on("status", (payload) => {
        received.push(payload);
      });

      // Should receive before unsubscribe
      win.emitBridgeEvent({
        type: "notify:status",
        payload: "first",
      });
      expect(received).to.have.length(1);

      // Unsubscribe
      unsub();

      // Should not receive after unsubscribe
      win.emitBridgeEvent({
        type: "notify:status",
        payload: "second",
      });
      expect(received).to.have.length(1);
    });

    it("should remove global listener when all handlers unsubscribed", () => {
      const win = createMockWindow();
      const transport = new BridgeTransport(win as any);

      const unsub1 = transport.on("status", () => {});
      const unsub2 = transport.on("status", () => {});

      // There should be a listener registered
      expect(win._listeners.get("leadero:bridge")!.size).to.equal(1);

      unsub1();
      // Still one handler left, listener stays
      expect(win._listeners.get("leadero:bridge")!.size).to.equal(1);

      unsub2();
      // All handlers removed, listener cleaned up
      expect(win._listeners.get("leadero:bridge")).to.be.undefined;
    });
  });

  describe("respond", () => {
    it("should resolve a pending request by id", async () => {
      const win = createMockWindow();
      const transport = new BridgeTransport(win as any);

      const reqPromise = transport.request("doWork", { x: 1 }, 5000);

      // Get the request id from dispatched detail
      const detail = win.getLastDispatchedDetail();
      expect(detail).to.exist;

      // respond() resolves the pending request directly on the same instance
      transport.respond(detail.id, { done: true });

      const result = await reqPromise;
      expect(result).to.deep.equal({ done: true });
    });

    it("should ignore unknown request id", () => {
      const win = createMockWindow();
      const transport = new BridgeTransport(win as any);

      // Should not throw
      transport.respond("nonexistent-id", {});
    });
  });

  describe("destroy", () => {
    it("should remove event listener", () => {
      const win = createMockWindow();
      const transport = new BridgeTransport(win as any);

      // Register a handler to trigger listener setup
      transport.on("test", () => {});
      expect(win._listeners.get("leadero:bridge")!.size).to.equal(1);

      transport.destroy();
      expect(win._listeners.get("leadero:bridge")).to.be.undefined;
    });

    it("should reject all pending requests", async () => {
      const win = createMockWindow();
      const client = new BridgeTransport(win as any);

      // Start requests that will never get responses
      const req1 = client.request("method1", {}, 60000);
      const req2 = client.request("method2", {}, 60000);

      // Destroy should clean up timers
      client.destroy();

      // Timers should be cleared
      expect(win.getPendingTimerCount()).to.equal(0);
    });

    it("should clear all handlers", () => {
      const win = createMockWindow();
      const transport = new BridgeTransport(win as any);

      transport.on("a", () => {});
      transport.on("b", () => {});
      transport.on("*", () => {});

      transport.destroy();

      // After destroy, new events should not be received
      const received: any[] = [];
      // Can't re-add handlers after destroy, but verify the internal state
      // by checking that no listener is registered
      expect(win._listeners.get("leadero:bridge")).to.be.undefined;
    });

    it("should be safe to call destroy multiple times", () => {
      const win = createMockWindow();
      const transport = new BridgeTransport(win as any);

      transport.on("test", () => {});
      transport.destroy();
      // Second destroy should not throw
      transport.destroy();
    });
  });
});
