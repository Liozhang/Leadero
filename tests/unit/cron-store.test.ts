import "../setup";
import { expect } from "chai";
import * as CronStore from "../../src/core/cron/CronStore";
import type { CronJob } from "../../src/core/cron/types";

function makeJob(overrides: Partial<CronJob> = {}): CronJob {
  return {
    id: overrides.id ?? "test-job-1",
    name: overrides.name ?? "Test Job",
    description: overrides.description ?? "A test cron job",
    enabled: overrides.enabled ?? true,
    schedule: overrides.schedule ?? { kind: "cron", expr: "0 * * * *" },
    state: overrides.state ?? { nextRunAt: Date.now() + 60000, lastRunAt: null, consecutiveErrors: 0, lastResult: null },
    payload: overrides.payload ?? { kind: "agentTurn", message: "test" },
    createdAt: overrides.createdAt ?? Date.now(),
    updatedAt: overrides.updatedAt ?? Date.now(),
  };
}

describe("CronStore", () => {
  beforeEach(async () => {
    testUtils.resetStores();
    // Reset schema version so initialize creates the table
    Zotero.Prefs.clear("extensions.zotero.leadero.cronSchemaVersion");
  });

  describe("initialize", () => {
    it("should create table without error", async () => {
      await CronStore.initialize();
      const version = Zotero.Prefs.get("extensions.zotero.leadero.cronSchemaVersion", true);
      expect(version).to.equal(1);
    });

    it("should be idempotent", async () => {
      await CronStore.initialize();
      await CronStore.initialize();
      const version = Zotero.Prefs.get("extensions.zotero.leadero.cronSchemaVersion", true);
      expect(version).to.equal(1);
    });
  });

  describe("save / get", () => {
    it("should save and retrieve a job", async () => {
      const job = makeJob();
      await CronStore.save(job);
      const retrieved = await CronStore.get(job.id);
      expect(retrieved).to.not.be.null;
      expect(retrieved!.id).to.equal(job.id);
      expect(retrieved!.name).to.equal(job.name);
    });

    it("should return null for non-existent job", async () => {
      const result = await CronStore.get("nonexistent");
      expect(result).to.be.null;
    });

    it("should overwrite on re-save", async () => {
      const job = makeJob({ name: "Original" });
      await CronStore.save(job);
      const updated = makeJob({ id: job.id, name: "Updated" });
      await CronStore.save(updated);
      const retrieved = await CronStore.get(job.id);
      expect(retrieved!.name).to.equal("Updated");
    });
  });

  describe("list", () => {
    it("should return all jobs", async () => {
      await CronStore.save(makeJob({ id: "a" }));
      await CronStore.save(makeJob({ id: "b" }));
      const jobs = await CronStore.list();
      expect(jobs).to.have.length(2);
    });

    it("should return empty array when no jobs", async () => {
      const jobs = await CronStore.list();
      expect(jobs).to.have.length(0);
    });
  });

  describe("listEnabled", () => {
    it("should return only enabled jobs", async () => {
      await CronStore.save(makeJob({ id: "enabled", enabled: true }));
      await CronStore.save(makeJob({ id: "disabled", enabled: false }));
      const jobs = await CronStore.listEnabled();
      expect(jobs).to.have.length(1);
      expect(jobs[0].id).to.equal("enabled");
    });
  });

  describe("remove", () => {
    it("should delete a job by id", async () => {
      await CronStore.save(makeJob({ id: "to-remove" }));
      await CronStore.remove("to-remove");
      const result = await CronStore.get("to-remove");
      expect(result).to.be.null;
    });
  });

  describe("updateState", () => {
    it("should merge state into existing job", async () => {
      const job = makeJob({ id: "state-test" });
      job.state.nextRunAt = 100000;
      await CronStore.save(job);

      await CronStore.updateState("state-test", { consecutiveErrors: 3 });
      const updated = await CronStore.get("state-test");
      expect(updated!.state.consecutiveErrors).to.equal(3);
      // nextRunAt should be preserved
      expect(updated!.state.nextRunAt).to.equal(100000);
    });

    it("should do nothing for non-existent job", async () => {
      // Should not throw
      await CronStore.updateState("nonexistent", { consecutiveErrors: 1 });
    });
  });

  describe("generateId", () => {
    it("should produce 'cron_' prefixed ID", () => {
      const id = CronStore.generateId();
      expect(id).to.match(/^cron_/);
    });

    it("should produce unique IDs on successive calls", () => {
      const ids = new Set([CronStore.generateId(), CronStore.generateId(), CronStore.generateId()]);
      expect(ids.size).to.equal(3);
    });
  });
});
