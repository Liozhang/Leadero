/**
 * Bridge Protocol — scenario tests.
 *
 * Tests the communication protocol layer:
 * - PostMessageBridge: iframe ↔ parent postMessage communication
 * - BridgeTransport: CustomEvent-based transport
 * - replaceUndefined/restoreUndefined serialization
 */

import { expect } from "chai";
import sinon from "sinon";

let PostMessageBridge: any;
let restoreUndefined: any;
let BridgeTransport: any;

describe("Scenario: Bridge Protocol", () => {
  let clock: sinon.SinonFakeTimers;
  let origWindow: any;

  before(async () => {
    const pmMod = await import("../../src/bridge/PostMessageBridge");
    PostMessageBridge = pmMod.PostMessageBridge;
    restoreUndefined = pmMod.restoreUndefined;

    BridgeTransport = (await import("../../src/bridge/BridgeTransport")).BridgeTransport;
  });

  beforeEach(() => {
    origWindow = (globalThis as any).window;
    clock = sinon.useFakeTimers();
  });

  afterEach(() => {
    clock.restore();
    (globalThis as any).window = origWindow;
  });

  // ── restoreUndefined ──

  describe("restoreUndefined", () => {
    it("should convert sentinel back to undefined", () => {
      expect(restoreUndefined({ __leadero_undefined__: true })).to.be.undefined;
    });

    it("should restore nested sentinels", () => {
      const input = { a: { b: { __leadero_undefined__: true } }, c: "hello" };
      const result = restoreUndefined(input);
      expect(result.a.b).to.be.undefined;
      expect(result.c).to.equal("hello");
    });

    it("should handle arrays with sentinels", () => {
      const input = [{ __leadero_undefined__: true }, "text", 42];
      const result = restoreUndefined(input);
      expect(result[0]).to.be.undefined;
      expect(result[1]).to.equal("text");
      expect(result[2]).to.equal(42);
    });

    it("should pass through primitives and null unchanged", () => {
      expect(restoreUndefined(null)).to.be.null;
      expect(restoreUndefined(42)).to.equal(42);
      expect(restoreUndefined("text")).to.equal("text");
      expect(restoreUndefined(true)).to.be.true;
    });

    it("should not treat objects with extra keys as sentinel", () => {
      const input = { __leadero_undefined__: true, other: "data" };
      const result = restoreUndefined(input);
      // Should NOT convert to undefined because it has extra keys
      expect(result).to.be.an("object");
      expect(result.__leadero_undefined__).to.be.true;
      expect(result.other).to.equal("data");
    });
  });

  // ── PostMessageBridge ──

  describe("PostMessageBridge", () => {
    let mockParent: any;
    let storedListener: any;

    beforeEach(() => {
      mockParent = { postMessage: sinon.stub() };
      storedListener = null;

      (globalThis as any).window = {
        addEventListener: sinon.stub().callsFake((_event: string, handler: any) => {
          storedListener = handler;
        }),
        removeEventListener: sinon.stub(),
        setTimeout: (fn: Function, ms: number) => globalThis.setTimeout(fn, ms),
        clearTimeout: (id: any) => globalThis.clearTimeout(id),
      };
    });

    it("should send leadero-req via postMessage on request()", async () => {
      const bridge = new PostMessageBridge(mockParent);
      bridge.request("test-method", { data: 123 });

      expect(mockParent.postMessage.calledOnce).to.be.true;
      const sent = mockParent.postMessage.firstCall.args[0];
      expect(sent.type).to.equal("leadero-req");
      expect(sent.method).to.equal("test-method");
      expect(sent.payload).to.deep.equal({ data: 123 });
    });

    it("should replace undefined with sentinel in request payload", async () => {
      const bridge = new PostMessageBridge(mockParent);
      bridge.request("test", { a: undefined });

      const sent = mockParent.postMessage.firstCall.args[0];
      expect(sent.payload.a.__leadero_undefined__).to.be.true;
    });

    it("should resolve request when leadero-res received", async () => {
      const bridge = new PostMessageBridge(mockParent);
      const reqPromise = bridge.request("test-method");

      const sent = mockParent.postMessage.firstCall.args[0];
      storedListener({
        data: { type: "leadero-res", id: sent.id, payload: { result: "ok" } },
      });

      const result = await reqPromise;
      expect(result).to.deep.equal({ result: "ok" });
    });

    it("should restore undefined sentinel in response payload", async () => {
      const bridge = new PostMessageBridge(mockParent);
      const reqPromise = bridge.request("test");

      const sent = mockParent.postMessage.firstCall.args[0];
      storedListener({
        data: {
          type: "leadero-res",
          id: sent.id,
          payload: { value: { __leadero_undefined__: true } },
        },
      });

      const result = await reqPromise;
      expect(result.value).to.be.undefined;
    });

    it("should reject request on timeout", async () => {
      const bridge = new PostMessageBridge(mockParent);
      const reqPromise = bridge.request("slow-method", {}, 5000);

      clock.tick(5100);

      try {
        await reqPromise;
        expect.fail("Should have rejected");
      } catch (err: any) {
        expect(err.message).to.include("timeout");
        expect(err.message).to.include("slow-method");
      }
    });

    it("should reject request immediately after destroy()", async () => {
      const bridge = new PostMessageBridge(mockParent);
      bridge.destroy();

      try {
        await bridge.request("after-destroy");
        expect.fail("Should have rejected");
      } catch (err: any) {
        expect(err.message).to.include("destroyed");
      }
    });

    it("should send leadero-notify via postMessage on notify()", () => {
      const bridge = new PostMessageBridge(mockParent);
      bridge.notify("test-event", { info: "hello" });

      expect(mockParent.postMessage.calledOnce).to.be.true;
      const sent = mockParent.postMessage.firstCall.args[0];
      expect(sent.type).to.equal("leadero-notify");
      expect(sent.event).to.equal("test-event");
    });

    it("should not send notification after destroy()", () => {
      const bridge = new PostMessageBridge(mockParent);
      bridge.destroy();
      bridge.notify("should-not-send");

      expect(mockParent.postMessage.called).to.be.false;
    });

    it("should invoke handler when leadero-notify received", () => {
      const bridge = new PostMessageBridge(mockParent);
      const handler = sinon.stub();
      bridge.on("test-event", handler);

      storedListener({
        data: { type: "leadero-notify", event: "test-event", payload: { msg: "hi" } },
      });

      expect(handler.calledOnce).to.be.true;
      expect(handler.firstCall.args[0]).to.deep.equal({ msg: "hi" });
    });

    it("should support multiple handlers for same event", () => {
      const bridge = new PostMessageBridge(mockParent);
      const h1 = sinon.stub();
      const h2 = sinon.stub();
      bridge.on("test-event", h1);
      bridge.on("test-event", h2);

      storedListener({
        data: { type: "leadero-notify", event: "test-event", payload: {} },
      });

      expect(h1.calledOnce).to.be.true;
      expect(h2.calledOnce).to.be.true;
    });

    it("should unsubscribe via returned function", () => {
      const bridge = new PostMessageBridge(mockParent);
      const handler = sinon.stub();
      const unsub = bridge.on("test-event", handler);
      unsub();

      storedListener({
        data: { type: "leadero-notify", event: "test-event", payload: {} },
      });

      expect(handler.called).to.be.false;
    });

    it("should clear pending timers on destroy()", () => {
      const bridge = new PostMessageBridge(mockParent);
      bridge.request("pending-request", {}, 30000);
      bridge.destroy();

      // Advance clock past timeout — should NOT reject since timer was cleared
      clock.tick(31000);
      // No unhandled rejection = timer was properly cleared
    });

    it("should invoke wildcard handler for any leadero-notify event", () => {
      const bridge = new PostMessageBridge(mockParent);
      const wildcard = sinon.stub();
      bridge.on("*", wildcard);

      storedListener({
        data: { type: "leadero-notify", event: "anything", payload: { x: 1 } },
      });

      expect(wildcard.calledOnce).to.be.true;
    });

    it("should ignore non-leadero messages", () => {
      const bridge = new PostMessageBridge(mockParent);
      const handler = sinon.stub();
      bridge.on("test", handler);

      storedListener({ data: { type: "other-message", event: "test", payload: {} } });

      expect(handler.called).to.be.false;
    });

    it("should not crash when handler throws", () => {
      const bridge = new PostMessageBridge(mockParent);
      const badHandler = () => { throw new Error("handler boom"); };
      const goodHandler = sinon.stub();
      bridge.on("test-event", badHandler);
      bridge.on("test-event", goodHandler);

      // Should not throw — error is caught internally
      storedListener({
        data: { type: "leadero-notify", event: "test-event", payload: {} },
      });

      // Good handler should still be called
      expect(goodHandler.calledOnce).to.be.true;
    });

    it("should remove message listener on destroy()", () => {
      const bridge = new PostMessageBridge(mockParent);
      bridge.destroy();

      expect((globalThis as any).window.removeEventListener.calledOnce).to.be.true;
    });
  });

  // ── BridgeTransport ──

  describe("BridgeTransport", () => {
    let mockWin: any;
    let storedListener: any;
    let dispatched: any[];

    beforeEach(() => {
      dispatched = [];
      storedListener = null;

      mockWin = {
        addEventListener: sinon.stub().callsFake((_event: string, handler: any) => {
          storedListener = handler;
        }),
        removeEventListener: sinon.stub(),
        dispatchEvent: sinon.stub().callsFake((evt: any) => { dispatched.push(evt); }),
        CustomEvent: class {
          detail: any;
          constructor(_type: string, opts?: any) { this.detail = opts?.detail; }
        },
        setTimeout: (fn: Function, ms: number) => globalThis.setTimeout(fn, ms),
        clearTimeout: (id: any) => globalThis.clearTimeout(id),
      };
    });

    it("should dispatch CustomEvent with req: prefix on request()", () => {
      const transport = new BridgeTransport(mockWin);
      transport.request("test-type", { data: 123 });

      expect(dispatched.length).to.be.greaterThan(0);
      const msg = dispatched[0].detail;
      expect(msg.type).to.equal("req:test-type");
      expect(msg.payload).to.deep.equal({ data: 123 });
    });

    it("should resolve via respond()", async () => {
      const transport = new BridgeTransport(mockWin);
      const reqPromise = transport.request("test");

      const msg = dispatched[0].detail;
      transport.respond(msg.id, { result: "ok" });

      const result = await reqPromise;
      expect(result).to.deep.equal({ result: "ok" });
    });

    it("should resolve via CustomEvent with correlationId", async () => {
      const transport = new BridgeTransport(mockWin);
      // Set up listener by registering a handler first
      transport.on("some-event", sinon.stub());

      const reqPromise = transport.request("test");
      const msg = dispatched[0].detail;

      // Simulate response event via the stored listener
      storedListener({ detail: { correlationId: msg.id, payload: { from: "event" } } });

      const result = await reqPromise;
      expect(result).to.deep.equal({ from: "event" });
    });

    it("should reject request on timeout", async () => {
      const transport = new BridgeTransport(mockWin);
      const reqPromise = transport.request("slow", {}, 5000);

      clock.tick(5100);

      try {
        await reqPromise;
        expect.fail("Should have rejected");
      } catch (err: any) {
        expect(err.message).to.include("timeout");
        expect(err.message).to.include("slow");
      }
    });

    it("should dispatch notify: prefixed CustomEvent on notify()", () => {
      const transport = new BridgeTransport(mockWin);
      transport.notify("progress", { status: "running" });

      expect(dispatched.length).to.be.greaterThan(0);
      const msg = dispatched[0].detail;
      expect(msg.type).to.equal("notify:progress");
    });

    it("should invoke handler when notification received", () => {
      const transport = new BridgeTransport(mockWin);
      const handler = sinon.stub();
      transport.on("progress", handler);

      storedListener({ detail: { type: "notify:progress", payload: { status: "running" } } });

      expect(handler.calledOnce).to.be.true;
      expect(handler.firstCall.args[0]).to.deep.equal({ status: "running" });
    });

    it("should unsubscribe via returned function", () => {
      const transport = new BridgeTransport(mockWin);
      const handler = sinon.stub();
      const unsub = transport.on("progress", handler);
      unsub();

      // Need to re-set up listener since unsub may remove it
      storedListener({ detail: { type: "notify:progress", payload: {} } });

      expect(handler.called).to.be.false;
    });

    it("should ignore respond() for unknown requestId", () => {
      const transport = new BridgeTransport(mockWin);
      // Should not throw
      transport.respond("unknown-id", { data: "test" });
    });

    it("should destroy and remove event listener", () => {
      const transport = new BridgeTransport(mockWin);
      transport.on("event", sinon.stub());
      transport.request("pending", {}, 30000);

      transport.destroy();

      expect(mockWin.removeEventListener.calledOnce).to.be.true;
    });

    it("should not crash when handler throws", () => {
      const transport = new BridgeTransport(mockWin);
      const badHandler = () => { throw new Error("boom"); };
      const goodHandler = sinon.stub();
      transport.on("event", badHandler);
      transport.on("event", goodHandler);

      storedListener({ detail: { type: "notify:event", payload: {} } });

      expect(goodHandler.calledOnce).to.be.true;
    });
  });
});
