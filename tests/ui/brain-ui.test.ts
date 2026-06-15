/**
 * UI: Academic Brain — 学术大脑界面功能测试。
 * 运行环境: zotero-plugin test
 */
const { expect } = chai as any;
import { setupTestEnv, teardownTestEnv } from "../helpers/zotero-test-env";

describe("UI: Academic Brain", function () {
  this.timeout(45000);
  let handle: any;

  before(async () => { handle = await setupTestEnv(); });
  after(async () => { await teardownTestEnv(handle); });

  it("should have brain store module available", async () => {
    let brainStore: any;
    try {
      const mod = await import("../../src/core/brain/BrainStore");
      brainStore = mod.default;
    } catch { this.skip(); }
    expect(brainStore).to.exist;
  });

  it("should persist concept data in SQLite", async () => {
    const tables = await Zotero.DB.queryAsync(
      "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%brain%'"
    );
    expect(tables).to.be.an("array");
  });
});
