/**
 * Unit tests for diagnostics skill handler.
 *
 * Covers: diagnoseTools.
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";

describe("diagnostics handler", () => {
  let sandbox: sinon.SinonSandbox;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
  });

  afterEach(() => {
    sandbox.restore();
  });

  // ── diagnoseTools ─────────────────────────────────────────────

  describe("diagnoseTools", () => {
    it("should return summary with total, ok, errors, skipped counts", async function () {
      this.timeout(30000);

      const handlers = (await import("../../src/core/skill/builtin/handlers/diagnostics")).default;
      const result = await handlers.diagnoseTools({});

      expect(result).to.have.property("summary");
      expect(result.summary).to.have.property("total");
      expect(result.summary).to.have.property("ok");
      expect(result.summary).to.have.property("errors");
      expect(result.summary).to.have.property("skipped");
      expect(result.summary).to.have.property("missing");
      expect(result.summary).to.have.property("durationMs");
      expect(result.summary.total).to.be.a("number").that.is.at.least(0);
    });

    it("should return results array with status per tool", async function () {
      this.timeout(30000);

      const handlers = (await import("../../src/core/skill/builtin/handlers/diagnostics")).default;
      const result = await handlers.diagnoseTools({});

      expect(result).to.have.property("results");
      expect(result.results).to.be.an("array");
      if (result.results.length > 0) {
        const first = result.results[0];
        expect(first).to.have.property("id");
        expect(first).to.have.property("handler");
        expect(first).to.have.property("status");
        expect(["ok", "skip", "missing-handler", "runtime-error"]).to.include(first.status);
      }
    });

    it("should skip tools in SKIP_TOOLS list", async function () {
      this.timeout(30000);

      const handlers = (await import("../../src/core/skill/builtin/handlers/diagnostics")).default;
      const result = await handlers.diagnoseTools({});

      const skippedIds = result.results
        .filter((r: any) => r.status === "skip")
        .map((r: any) => r.id);

      // Known skip entries
      expect(skippedIds).to.include("import-article");
      expect(skippedIds).to.include("delete-item");
      expect(skippedIds).to.include("smoke-test-tools");
    });

    it("should include failed tools with error details", async function () {
      this.timeout(30000);

      const handlers = (await import("../../src/core/skill/builtin/handlers/diagnostics")).default;
      const result = await handlers.diagnoseTools({});

      expect(result).to.have.property("failed");
      expect(result.failed).to.be.an("array");
      for (const f of result.failed) {
        expect(f).to.have.property("id");
        expect(f).to.have.property("status");
        expect(f.status).to.not.equal("ok");
        expect(f.status).to.not.equal("skip");
      }
    });

    it("should complete within reasonable time", async function () {
      this.timeout(30000);

      const handlers = (await import("../../src/core/skill/builtin/handlers/diagnostics")).default;
      const start = Date.now();
      await handlers.diagnoseTools({});
      const duration = Date.now() - start;

      // Should complete within 20 seconds
      expect(duration).to.be.lessThan(20000);
    });
  });
});
