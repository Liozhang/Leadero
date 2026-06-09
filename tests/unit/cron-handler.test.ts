/**
 * Unit tests for cron skill handlers.
 *
 * Covers: cronListJobs, cronCreateJob, cronUpdateJob, cronDeleteJob, cronRunJob.
 * Stubs cronScheduler module before importing handler.
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";

// Stub cronScheduler BEFORE importing the handler module.
// cronScheduler is imported statically in cron.ts, so we stub the object
// on globalThis.Zotero since that's not how it works — it's imported from
// ../../../cron/CronScheduler. We need to stub it at the module level.
//
// Strategy: Create the mock object, export it, then use sinon to replace
// the module's exports. But in ESM, we can't easily replace static imports.
//
// Instead, we test the handler by providing the cronScheduler mock
// through the module system. Since cron.ts imports cronScheduler as:
//   import cronScheduler from "../../../cron/CronScheduler";
// We create a mock that will be found at that path.

// The CronScheduler.ts file exists at src/core/cron/CronScheduler.ts
// and exports a default class instance. We need to stub it properly.
// In ESM with tsx, we can't intercept static imports, so we mock the
// methods on the actual singleton after it's created.

// Actually, we can use a different approach: test the handler functions
// in isolation by providing our own mock cronScheduler and binding them.
// Since the handler object methods reference cronScheduler, we can:
// 1. Import the handler
// 2. Stub all cronScheduler methods

describe("cron handler", () => {
  let sandbox: sinon.SinonSandbox;
  let handlers: any;

  beforeEach(async () => {
    sandbox = sinon.createSandbox();

    // Import handler and stub cronScheduler methods
    const mod = await import("../../src/core/skill/builtin/handlers/cron");
    handlers = mod.default;

    // Stub cronScheduler — it's imported statically so we stub the singleton
    const cronMod = await import("../../src/core/cron/CronScheduler");
    const scheduler = (cronMod as any).default;

    sandbox.stub(scheduler, "listJobs").resolves([]);
    sandbox.stub(scheduler, "addJob").resolves({ id: "job-1", name: "test" });
    sandbox.stub(scheduler, "updateJob").resolves({ id: "job-1" });
    sandbox.stub(scheduler, "removeJob").resolves();
    sandbox.stub(scheduler, "runJob").resolves({ success: true, content: "done", durationMs: 50 });
  });

  afterEach(() => {
    sandbox.restore();
  });

  // ── cronListJobs ──────────────────────────────────────────────

  describe("cronListJobs", () => {
    it("should return empty jobs list when no jobs", async () => {
      const result = await handlers.cronListJobs();

      expect(result.jobs).to.be.an("array");
      expect(result.jobs).to.have.length(0);
    });

    it("should map scheduler jobs to handler format", async () => {
      // Access the underlying scheduler stub
      const cronMod = await import("../../src/core/cron/CronScheduler");
      const scheduler = (cronMod as any).default;
      (scheduler.listJobs as any).restore();
      sandbox.stub(scheduler, "listJobs").resolves([
        {
          id: "j1",
          name: "Daily digest",
          enabled: true,
          schedule: { kind: "every", everyMs: 86400000 },
          state: { nextRunAt: 1000, lastRunAt: 0, lastStatus: null },
        },
        {
          id: "j2",
          name: "Cron job",
          enabled: false,
          schedule: { kind: "cron", expr: "0 9 * * 1-5" },
          state: { nextRunAt: 2000, lastRunAt: 500, lastStatus: "ok" },
        },
      ]);

      const result = await handlers.cronListJobs();

      expect(result.jobs).to.have.length(2);
      expect(result.jobs[0].id).to.equal("j1");
      expect(result.jobs[0].name).to.equal("Daily digest");
      expect(result.jobs[0].enabled).to.be.true;
      expect(result.jobs[0].schedule).to.equal("every 86400000ms");
      expect(result.jobs[1].schedule).to.equal("0 9 * * 1-5");
      expect(result.jobs[1].lastStatus).to.equal("ok");
    });
  });

  // ── cronCreateJob ────────────────────────────────────────────

  describe("cronCreateJob", () => {
    it("should create a job and return success", async () => {
      const cronMod = await import("../../src/core/cron/CronScheduler");
      const scheduler = (cronMod as any).default;
      (scheduler.addJob as any).restore();
      sandbox.stub(scheduler, "addJob").resolves({ id: "new-job", name: "Test job" });

      const result = await handlers.cronCreateJob({
        name: "Test job",
        schedule: "every 5m",
        message: "Run daily report",
      });

      expect(result.success).to.be.true;
      expect(result.job).to.deep.equal({ id: "new-job", name: "Test job" });
    });

    it("should create job as enabled by default", async () => {
      const cronMod = await import("../../src/core/cron/CronScheduler");
      const scheduler = (cronMod as any).default;
      (scheduler.addJob as any).restore();
      const addStub = sandbox.stub(scheduler, "addJob").resolves({ id: "j1", name: "Auto" });

      await handlers.cronCreateJob({
        name: "Auto",
        schedule: "0 8 * * *",
        message: "morning",
      });

      const callArgs = addStub.firstCall.args[0];
      expect(callArgs.enabled).to.be.true;
    });

    it("should pass enabled=false when specified", async () => {
      const cronMod = await import("../../src/core/cron/CronScheduler");
      const scheduler = (cronMod as any).default;
      (scheduler.addJob as any).restore();
      const addStub = sandbox.stub(scheduler, "addJob").resolves({ id: "j2", name: "Disabled" });

      await handlers.cronCreateJob({
        name: "Disabled",
        schedule: "every 1h",
        message: "test",
        enabled: false,
      });

      const callArgs = addStub.firstCall.args[0];
      expect(callArgs.enabled).to.be.false;
    });

    it("should parse 'every Ns/m/h' schedule correctly", async () => {
      const cronMod = await import("../../src/core/cron/CronScheduler");
      const scheduler = (cronMod as any).default;
      (scheduler.addJob as any).restore();
      const addStub = sandbox.stub(scheduler, "addJob").resolves({ id: "j3", name: "Interval" });

      await handlers.cronCreateJob({
        name: "Interval",
        schedule: "every 30s",
        message: "frequent",
      });

      const callArgs = addStub.firstCall.args[0];
      expect(callArgs.schedule).to.deep.equal({ kind: "every", everyMs: 30000 });
    });

    it("should parse 'every N minutes' correctly", async () => {
      const cronMod = await import("../../src/core/cron/CronScheduler");
      const scheduler = (cronMod as any).default;
      (scheduler.addJob as any).restore();
      const addStub = sandbox.stub(scheduler, "addJob").resolves({ id: "j4", name: "Mins" });

      await handlers.cronCreateJob({
        name: "Mins",
        schedule: "every 10 minutes",
        message: "test",
      });

      const callArgs = addStub.firstCall.args[0];
      expect(callArgs.schedule).to.deep.equal({ kind: "every", everyMs: 600000 });
    });

    it("should treat non-pattern schedule as cron expression", async () => {
      const cronMod = await import("../../src/core/cron/CronScheduler");
      const scheduler = (cronMod as any).default;
      (scheduler.addJob as any).restore();
      const addStub = sandbox.stub(scheduler, "addJob").resolves({ id: "j4", name: "Cron" });

      await handlers.cronCreateJob({
        name: "Cron",
        schedule: "0 */2 * * *",
        message: "bi-hourly",
      });

      const callArgs = addStub.firstCall.args[0];
      expect(callArgs.schedule).to.deep.equal({ kind: "cron", expr: "0 */2 * * *" });
    });
  });

  // ── cronUpdateJob ────────────────────────────────────────────

  describe("cronUpdateJob", () => {
    it("should update job name", async () => {
      const cronMod = await import("../../src/core/cron/CronScheduler");
      const scheduler = (cronMod as any).default;
      (scheduler.updateJob as any).restore();
      sandbox.stub(scheduler, "updateJob").resolves({ id: "j1" });

      const result = await handlers.cronUpdateJob({ id: "j1", name: "Renamed" });

      expect(result.success).to.be.true;
    });

    it("should return false when update fails (null)", async () => {
      const cronMod = await import("../../src/core/cron/CronScheduler");
      const scheduler = (cronMod as any).default;
      (scheduler.updateJob as any).restore();
      sandbox.stub(scheduler, "updateJob").resolves(null);

      const result = await handlers.cronUpdateJob({ id: "nonexistent", name: "X" });

      expect(result.success).to.be.false;
    });

    it("should parse schedule on update", async () => {
      const cronMod = await import("../../src/core/cron/CronScheduler");
      const scheduler = (cronMod as any).default;
      (scheduler.updateJob as any).restore();
      const updateStub = sandbox.stub(scheduler, "updateJob").resolves({ id: "j1" });

      await handlers.cronUpdateJob({ id: "j1", schedule: "every 10m" });

      const patch = updateStub.firstCall.args[1];
      expect(patch.schedule).to.deep.equal({ kind: "every", everyMs: 600000 });
    });

    it("should update message in payload", async () => {
      const cronMod = await import("../../src/core/cron/CronScheduler");
      const scheduler = (cronMod as any).default;
      (scheduler.updateJob as any).restore();
      const updateStub = sandbox.stub(scheduler, "updateJob").resolves({ id: "j1" });

      await handlers.cronUpdateJob({ id: "j1", message: "new message" });

      const patch = updateStub.firstCall.args[1];
      expect(patch.payload).to.deep.equal({ kind: "agentTurn", message: "new message" });
    });
  });

  // ── cronDeleteJob ────────────────────────────────────────────

  describe("cronDeleteJob", () => {
    it("should delete a job and return success", async () => {
      const result = await handlers.cronDeleteJob({ id: "j1" });

      expect(result.success).to.be.true;
    });
  });

  // ── cronRunJob ──────────────────────────────────────────────

  describe("cronRunJob", () => {
    it("should run a job and return result", async () => {
      const cronMod = await import("../../src/core/cron/CronScheduler");
      const scheduler = (cronMod as any).default;
      (scheduler.runJob as any).restore();
      sandbox.stub(scheduler, "runJob").resolves({ success: true, content: "Report generated", durationMs: 120 });

      const result = await handlers.cronRunJob({ id: "j1" });

      expect(result.success).to.be.true;
      expect(result.content).to.equal("Report generated");
      expect(result.durationMs).to.equal(120);
    });

    it("should propagate run failure", async () => {
      const cronMod = await import("../../src/core/cron/CronScheduler");
      const scheduler = (cronMod as any).default;
      (scheduler.runJob as any).restore();
      sandbox.stub(scheduler, "runJob").resolves({ success: false, error: "Job not found", durationMs: 5 });

      const result = await handlers.cronRunJob({ id: "ghost" });

      expect(result.success).to.be.false;
      expect(result.error).to.equal("Job not found");
    });
  });
});
