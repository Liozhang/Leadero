import "../setup";
import { expect } from "chai";
import * as CronStore from "../../src/core/cron/CronStore";
import scheduler from "../../src/core/cron/CronScheduler";
import type { CronJobCreate } from "../../src/core/cron/types";

/** Use a fixed future timestamp so getNextRun is deterministic for kind:"at" */
const NEXT_RUN = new Date("2099-12-31T00:00:00Z").getTime();

function makeInput(overrides: Partial<CronJobCreate> = {}): CronJobCreate {
  return {
    name: "Test Job",
    enabled: true,
    schedule: { kind: "at", at: NEXT_RUN },
    payload: { kind: "agentTurn", message: "hello" },
    ...overrides,
  };
}

describe("CronScheduler", () => {
  beforeEach(async () => {
    (scheduler as any).initialized = false;
    (scheduler as any).timer = null;
    testUtils.resetStores();
    Zotero.Prefs.clear("extensions.zotero.leadero.cronSchemaVersion");
    await CronStore.initialize();
  });

  // ── initialize ──

  describe("initialize", () => {
    it("should set initialized=true", async () => {
      await scheduler.initialize();
      expect((scheduler as any).initialized).to.be.true;
    });

    it("should be idempotent", async () => {
      await scheduler.initialize();
      await scheduler.initialize();
      expect((scheduler as any).initialized).to.be.true;
    });
  });

  // ── destroy ──

  describe("destroy", () => {
    it("should clear initialized and stop timer", async () => {
      await scheduler.initialize();
      scheduler.destroy();
      expect((scheduler as any).initialized).to.be.false;
      expect((scheduler as any).timer).to.be.null;
    });
  });

  // ── addJob ──

  describe("addJob", () => {
    it("should generate a cron_ prefixed ID", async () => {
      const job = await scheduler.addJob(makeInput());
      expect(job.id).to.match(/^cron_/);
    });

    it("should set nextRunAt from getNextRun", async () => {
      const job = await scheduler.addJob(makeInput());
      expect(job.state.nextRunAt).to.equal(NEXT_RUN);
    });

    it("should auto-initialize if not initialized", async () => {
      expect((scheduler as any).initialized).to.be.false;
      await scheduler.addJob(makeInput());
      expect((scheduler as any).initialized).to.be.true;
    });
  });

  // ── updateJob ──

  describe("updateJob", () => {
    it("should recalculate nextRunAt when schedule changes", async () => {
      const created = await scheduler.addJob(makeInput());
      const NEW_RUN = new Date("2100-06-15T10:30:00Z").getTime();

      const updated = await scheduler.updateJob(created.id, {
        schedule: { kind: "at", at: NEW_RUN },
      });

      expect(updated).to.not.be.null;
      expect(updated!.state.nextRunAt).to.equal(NEW_RUN);
    });

    it("should return null for non-existent job", async () => {
      const result = await scheduler.updateJob("nonexistent", { name: "x" });
      expect(result).to.be.null;
    });
  });

  // ── runJob ──

  describe("runJob", () => {
    it("should return error for non-existent job", async () => {
      const result = await scheduler.runJob("nonexistent-id");
      expect(result.success).to.be.false;
      expect(result.error).to.include("Job not found: nonexistent-id");
    });
  });
});
