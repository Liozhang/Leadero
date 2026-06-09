import { expect } from "chai";
import sinon from "sinon";
import hookManager, { HOOK_EVENTS } from "../../src/core/hooks/HookManager";
import { agentEvents } from "../../src/core/agent/AgentEventBus";

// ─── HookManager ──────────────────────────────────────────────────

describe("HookManager", () => {
  const sandbox = sinon.createSandbox();
  const PREF_KEY = "extensions.zotero.leadero.hooks.config";

  afterEach(() => {
    // Clear hooks from prefs store directly
    (Zotero as any).Prefs.set(PREF_KEY, undefined, true);
    hookManager.unregisterAction("test-action");
    sandbox.restore();
  });

  /** Helper: set hooks config directly in prefStore, bypassing saveHooks require() */
  function setHooksConfig(hooks: any[]) {
    (Zotero as any).Prefs.set(PREF_KEY, JSON.stringify(hooks), true);
  }

  /** Helper: call dispatch (private) via initialize + emit */
  function initializeAndEmit(event: string, data?: any) {
    hookManager.initialize();
    agentEvents.emit(event, data);
  }

  it("should return empty array when no hooks configured", () => {
    (Zotero as any).Prefs.set(PREF_KEY, undefined, true);
    expect(hookManager.getHooks()).to.deep.equal([]);
  });

  it("should return hooks from prefs", () => {
    setHooksConfig([{ event: "session:end", action: "log", enabled: true }]);
    expect(hookManager.getHooks()).to.have.length(1);
    expect(hookManager.getHooks()[0].action).to.equal("log");
  });

  it("should return empty array for malformed JSON", () => {
    (Zotero as any).Prefs.set(PREF_KEY, "not json{", true);
    expect(hookManager.getHooks()).to.deep.equal([]);
  });

  it("should register and call action handler via dispatch", () => {
    const payloads: any[] = [];
    hookManager.registerAction("log", (payload) => payloads.push(payload));

    setHooksConfig([{ event: "session:end", action: "log", enabled: true }]);

    // Trigger dispatch via initialize + agentEvents
    initializeAndEmit("session:end", { sessionId: "test" });

    expect(payloads).to.have.length(1);
    expect(payloads[0].event).to.equal("session:end");
    expect(payloads[0].data).to.deep.equal({ sessionId: "test" });
    expect(payloads[0].timestamp).to.be.a("number");
  });

  it("should skip disabled hooks during dispatch", () => {
    const payloads: any[] = [];
    hookManager.registerAction("log", (payload) => payloads.push(payload));

    setHooksConfig([{ event: "session:end", action: "log", enabled: false }]);

    initializeAndEmit("session:end", {});

    expect(payloads).to.have.length(0);
  });

  it("should skip non-matching events during dispatch", () => {
    const payloads: any[] = [];
    hookManager.registerAction("log", (payload) => payloads.push(payload));

    setHooksConfig([{ event: "session:end", action: "log", enabled: true }]);

    initializeAndEmit("tool:call", {});

    expect(payloads).to.have.length(0);
  });

  it("should dispatch to multiple matching hooks", () => {
    const logPayloads: any[] = [];
    const trackPayloads: any[] = [];
    hookManager.registerAction("log", (p) => logPayloads.push(p));
    hookManager.registerAction("track", (p) => trackPayloads.push(p));

    setHooksConfig([
      { event: "session:end", action: "log", enabled: true },
      { event: "session:end", action: "track", enabled: true },
    ]);

    initializeAndEmit("session:end", {});

    expect(logPayloads).to.have.length(1);
    expect(trackPayloads).to.have.length(1);
  });

  it("should unregister action handler", () => {
    const payloads: any[] = [];
    hookManager.registerAction("temp", (p) => payloads.push(p));
    hookManager.unregisterAction("temp");

    setHooksConfig([{ event: "session:end", action: "temp", enabled: true }]);
    initializeAndEmit("session:end", {});

    expect(payloads).to.have.length(0);
  });

  it("should silently catch handler errors", () => {
    hookManager.registerAction("error-action", () => { throw new Error("test error"); });

    setHooksConfig([{ event: "session:end", action: "error-action", enabled: true }]);

    // Should not throw
    expect(() => initializeAndEmit("session:end", {})).to.not.throw();
  });

  it("should skip hooks with unregistered action", () => {
    setHooksConfig([{ event: "session:end", action: "nonexistent", enabled: true }]);
    // Should not throw
    expect(() => initializeAndEmit("session:end", {})).to.not.throw();
  });

  it("should export correct HOOK_EVENTS", () => {
    expect(HOOK_EVENTS).to.include("session:end");
    expect(HOOK_EVENTS).to.include("tool:call");
    expect(HOOK_EVENTS).to.include("memory:fact-remembered");
    expect(HOOK_EVENTS).to.include("agent:error");
    expect(HOOK_EVENTS).to.have.length(4);
  });
});
