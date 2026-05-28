/**
 * AgentEventBus — unit tests.
 *
 * Pure in-memory event bus. Zero external dependencies.
 */

import { expect } from "chai";
import { agentEvents } from "../../src/core/agent/AgentEventBus";

type Handler = (event: string, data: any) => void;

describe("AgentEventBus", () => {
  let handlers: Array<{ event: string; handler: Handler }> = [];

  afterEach(() => {
    for (const { event, handler } of handlers) {
      agentEvents.off(event, handler);
    }
    handlers = [];
  });

  function trackOn(event: string, handler: Handler) {
    handlers.push({ event, handler });
    agentEvents.on(event, handler);
  }

  it("should deliver event to registered handler", () => {
    const received: any[] = [];
    trackOn("test:fire", (ev, data) => received.push({ ev, data }));

    agentEvents.emit("test:fire", { value: 42 });

    expect(received).to.have.length(1);
    expect(received[0].ev).to.equal("test:fire");
    expect(received[0].data).to.deep.equal({ value: 42 });
  });

  it("should support multiple handlers for same event", () => {
    const h1: any[] = [];
    const h2: any[] = [];
    trackOn("test:multi", (_, d) => h1.push(d));
    trackOn("test:multi", (_, d) => h2.push(d));

    agentEvents.emit("test:multi", "hello");

    expect(h1).to.deep.equal(["hello"]);
    expect(h2).to.deep.equal(["hello"]);
  });

  it("should not deliver to handlers registered for other events", () => {
    const received: any[] = [];
    trackOn("test:a", (_, d) => received.push(d));

    agentEvents.emit("test:b", { other: true });

    expect(received).to.have.length(0);
  });

  it("should remove handler via off()", () => {
    const received: any[] = [];
    const handler: Handler = (_, d) => received.push(d);
    agentEvents.on("test:remove", handler);
    handlers.push({ event: "test:remove", handler });

    agentEvents.emit("test:remove", "before");
    agentEvents.off("test:remove", handler);
    agentEvents.emit("test:remove", "after");

    expect(received).to.deep.equal(["before"]);
  });

  it("should clean up event set when last handler removed", () => {
    const handler: Handler = () => {};
    agentEvents.on("test:cleanup", handler);
    agentEvents.off("test:cleanup", handler);

    // Re-register should still work
    const received: any[] = [];
    trackOn("test:cleanup", (_, d) => received.push(d));
    agentEvents.emit("test:cleanup", "works");

    expect(received).to.deep.equal(["works"]);
  });

  it("should swallow handler errors without affecting other handlers", () => {
    const received: any[] = [];
    trackOn("test:error", () => { throw new Error("boom"); });
    trackOn("test:error", (_, d) => received.push(d));

    // Should not throw
    agentEvents.emit("test:error", "safe");

    expect(received).to.deep.equal(["safe"]);
  });

  it("should handle emit with no handlers gracefully", () => {
    // Should not throw
    agentEvents.emit("test:unregistered", { data: 123 });
  });
});
