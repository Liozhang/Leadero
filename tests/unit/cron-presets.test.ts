import "../setup";
import { expect } from "chai";
import { getCronPresets } from "../../src/core/cron/presets";

describe("getCronPresets", () => {
  let presets: ReturnType<typeof getCronPresets>;

  beforeEach(() => {
    presets = getCronPresets();
  });

  it("should return exactly 5 presets", () => {
    expect(presets).to.have.length(5);
  });

  it("should have unique IDs for all presets", () => {
    const ids = presets.map(p => p.id);
    expect(new Set(ids).size).to.equal(ids.length);
  });

  it("each preset should have required fields", () => {
    for (const p of presets) {
      expect(p.id).to.be.a("string").that.is.not.empty;
      expect(p.name).to.be.a("string").that.is.not.empty;
      expect(p.description).to.be.a("string").that.is.not.empty;
      expect(p.enabled).to.be.a("boolean");
      expect(p.schedule).to.be.an("object");
      expect(p.schedule.kind).to.equal("cron");
      expect(p.schedule.expr).to.be.a("string").that.is.not.empty;
      expect(p.payload).to.be.an("object");
      expect(p.payload.kind).to.equal("agentTurn");
    }
  });

  it("all presets should be disabled by default", () => {
    for (const p of presets) {
      expect(p.enabled).to.be.false;
    }
  });

  it("all schedules should have valid 5-field cron expressions", () => {
    const cronExpr = /^[\d*/,-]+\s+[\d*/,-]+\s+[\d*/,-]+\s+[\d*/,-]+\s+[\d*/,-]+$/;
    for (const p of presets) {
      expect(p.schedule.expr).to.match(cronExpr);
    }
  });

  it("all payloads should have non-empty message", () => {
    for (const p of presets) {
      expect((p.payload as any).message).to.be.a("string").that.is.not.empty;
    }
  });

  it("preset-daily-summary should have academic soulId", () => {
    const daily = presets.find(p => p.id === "preset-daily-summary");
    expect(daily).to.exist;
    expect(daily!.soulId).to.equal("academic");
  });

  it("preset-daily-note-review should have creative soulId", () => {
    const noteReview = presets.find(p => p.id === "preset-daily-note-review");
    expect(noteReview).to.exist;
    expect(noteReview!.soulId).to.equal("creative");
  });

  it("preset IDs should start with 'preset-' prefix", () => {
    for (const p of presets) {
      expect(p.id).to.match(/^preset-/);
    }
  });
});
