import { expect } from "chai";
import sinon from "sinon";
import progressTracker from "../../src/core/progress/ProgressTracker";

// ─── ProgressTracker ──────────────────────────────────────────────

describe("ProgressTracker", () => {
  const sandbox = sinon.createSandbox();
  const events: any[] = [];
  let unsub: () => void;

  beforeEach(() => {
    events.length = 0;
    progressTracker.clear();
    unsub = progressTracker.subscribe((e) => events.push(e));
  });

  afterEach(() => {
    unsub?.();
    progressTracker.clear();
    sandbox.restore();
  });

  it("should start a progress operation and return ID", () => {
    const id = progressTracker.start({ type: "tool", name: "Search" });
    expect(id).to.be.a("string");
    expect(id).to.match(/^progress-/);
  });

  it("should emit start event", () => {
    progressTracker.start({ type: "tool", name: "Search" });
    expect(events).to.have.length(1);
    expect(events[0].type).to.equal("start");
    expect(events[0].data.name).to.equal("Search");
    expect(events[0].data.status).to.equal("running");
  });

  it("should update existing progress", () => {
    const id = progressTracker.start({ type: "tool", name: "Search", total: 100 });
    progressTracker.update(id, { current: 50, message: "Half done" });

    const data = progressTracker.get(id);
    expect(data!.current).to.equal(50);
    expect(data!.message).to.equal("Half done");
    expect(data!.total).to.equal(100);
  });

  it("should emit update event", () => {
    const id = progressTracker.start({ type: "tool", name: "Search" });
    progressTracker.update(id, { current: 1 });

    expect(events.length).to.be.at.least(2);
    expect(events[1].type).to.equal("update");
  });

  it("should complete a progress operation", () => {
    const id = progressTracker.start({ type: "tool", name: "Search" });
    progressTracker.complete(id, "Done");

    const data = progressTracker.get(id);
    expect(data!.status).to.equal("completed");
    expect(data!.completedAt).to.be.a("number");
  });

  it("should emit complete event", () => {
    const id = progressTracker.start({ type: "tool", name: "Search" });
    progressTracker.complete(id);

    const completeEvent = events.find(e => e.type === "complete");
    expect(completeEvent).to.exist;
  });

  it("should fail a progress operation with error", () => {
    const id = progressTracker.start({ type: "tool", name: "Search" });
    progressTracker.fail(id, "Network error");

    const data = progressTracker.get(id);
    expect(data!.status).to.equal("failed");
    expect(data!.error).to.equal("Network error");
  });

  it("should emit error event", () => {
    const id = progressTracker.start({ type: "tool", name: "Search" });
    progressTracker.fail(id, "Error");

    const errorEvent = events.find(e => e.type === "error");
    expect(errorEvent).to.exist;
    expect(errorEvent.data.error).to.equal("Error");
  });

  it("should return undefined for unknown ID", () => {
    expect(progressTracker.get("nonexistent")).to.be.undefined;
  });

  it("should return all progress operations", () => {
    progressTracker.start({ type: "tool", name: "A" });
    progressTracker.start({ type: "tool", name: "B" });
    expect(progressTracker.getAll()).to.have.length(2);
  });

  it("should return only active operations", () => {
    const id1 = progressTracker.start({ type: "tool", name: "Running" });
    const id2 = progressTracker.start({ type: "tool", name: "Completed" });
    progressTracker.complete(id2);

    expect(progressTracker.getActive()).to.have.length(1);
    expect(progressTracker.getActive()[0].name).to.equal("Running");
  });

  it("should report hasActive correctly", () => {
    expect(progressTracker.hasActive()).to.be.false;
    const id = progressTracker.start({ type: "tool", name: "Test" });
    expect(progressTracker.hasActive()).to.be.true;
    progressTracker.complete(id);
    expect(progressTracker.hasActive()).to.be.false;
  });

  it("should support unsubscribe", () => {
    let count = 0;
    const unsub = progressTracker.subscribe(() => count++);
    progressTracker.start({ type: "tool", name: "A" });
    expect(count).to.equal(1);

    unsub();
    progressTracker.start({ type: "tool", name: "B" });
    expect(count).to.equal(1);
  });

  it("should clear all progress and timers", () => {
    progressTracker.start({ type: "tool", name: "A" });
    progressTracker.start({ type: "tool", name: "B" });
    progressTracker.clear();
    expect(progressTracker.getAll()).to.have.length(0);
  });

  it("should be a no-op for unknown ID on update/complete/fail", () => {
    // Should not throw
    progressTracker.update("nonexistent", { current: 50 });
    progressTracker.complete("nonexistent");
    progressTracker.fail("nonexistent", "error");
    expect(events).to.have.length(0);
  });
});
