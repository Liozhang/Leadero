/**
 * Per-Store new API integration tests.
 *
 * Tests JCRStore first; CASSStore / WarningListStore follow identical pattern;
 * BeallsListStore has special three-table signature tested separately.
 *
 * C-1: clear / exportData use structured filters ({field, op, value}) which
 * are compiled to bound parameters — the raw `whereClause` SQL contract (and
 * the Zotero 7 raw-LIKE pitfalls that came with it) is gone.
 *
 * The DELETE-in-beforeEach helpers use bound LIKE params via direct
 * `Zotero.DB.queryAsync(sql, [params])`.
 */
const expect = window.expect;

// Per-run unique suffix so leftover rows from a previous crashed run can never
// collide with this run's UNIQUE-constrained keys. Combined with the afterEach
// "Test%" / "TestBealls%" cleanup (which catches any static-prefix residue),
// this eliminates the cross-run UNIQUE-constraint flakes documented below.
const RUN_SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

// Wrap all Plan 1 store tests in a top-level describe so afterEach only fires
// for tests in this file. Test residue accumulates in the user's persistent
// Zotero DB across runs and causes UNIQUE-constraint flakes.
describe("datasource stores (Plan 1)", function () {
  afterEach(async function () {
    try {
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_impact_factors WHERE journal_name LIKE ?`,
        ["Test%"],
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_cass_quartiles WHERE journal_name LIKE ?`,
        ["Test%"],
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_journal_warnings WHERE journal_name LIKE ?`,
        ["Test%"],
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_bealls_journals WHERE journal_name LIKE ?`,
        ["TestBealls%"],
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_bealls_publishers WHERE publisher_name LIKE ?`,
        ["TestBealls%"],
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_bealls_metrics WHERE metric_name LIKE ?`,
        ["TestBealls%"],
      );
    } catch (e) {
      // Gecko test env may swallow errors — log so cleanup failures surface.
      Zotero.debug(`[Leadero test] datasource afterEach cleanup error: ${e}`);
    }
  });

  describe("JCRStore new API", function () {
    this.timeout(30000);

    const TEST_PREFIX = `TestStoreAPI-${RUN_SUFFIX}`;

    beforeEach(async function () {
      try {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_impact_factors WHERE journal_name LIKE ?`,
          [`${TEST_PREFIX}%`],
        );
      } catch (e) {
        // Gecko test env may swallow errors — log so cleanup failures surface.
        Zotero.debug(`[Leadero test] JCR beforeEach cleanup error: ${e}`);
      }
    });

    async function getStore() {
      return (await Zotero.Leadero.testAccess.getStores()).jcrStore;
    }

    it("insert adds a new record", async function () {
      const store = await getStore();
      const result = await store.insert({
        jcr_year: 2024,
        journal_name: `${TEST_PREFIX} Ins A`,
        issn: "0100-0100",
        jif: 1.5,
      });
      expect(result.status).to.equal("inserted");
    });

    it("insert returns already-exists when key conflicts", async function () {
      const store = await getStore();
      await store.insert({
        jcr_year: 2024,
        journal_name: `${TEST_PREFIX} Ins B`,
        issn: "0101-0101",
        jif: 1.0,
      });
      const result = await store.insert({
        jcr_year: 2024,
        journal_name: `${TEST_PREFIX} Ins B`,
        issn: "0101-0101",
        jif: 99.9,
      });
      expect(result.status).to.equal("already-exists");
    });

    it("updateByKey modifies content", async function () {
      const store = await getStore();
      await store.insert({
        jcr_year: 2024,
        journal_name: `${TEST_PREFIX} Upd A`,
        issn: "0102-0102",
        jif: 1.0,
      });
      const result = await store.updateByKey(
        { jcr_year: 2024, journal_name: `${TEST_PREFIX} Upd A` },
        { jif: 5.5 },
      );
      expect(result.status).to.equal("updated");
    });

    it("deleteByKey removes the record", async function () {
      const store = await getStore();
      await store.insert({
        jcr_year: 2024,
        journal_name: `${TEST_PREFIX} Del A`,
        issn: "0103-0103",
        jif: 1.0,
      });
      const result = await store.deleteByKey({
        jcr_year: 2024,
        journal_name: `${TEST_PREFIX} Del A`,
      });
      expect(result.status).to.equal("deleted");
    });

    it("clear removes all rows and returns count (WHERE-scoped to test data)", async function () {
      const store = await getStore();
      await store.insert({
        jcr_year: 2024,
        journal_name: `${TEST_PREFIX} Clr A`,
        issn: "0104-0104",
      });
      await store.insert({
        jcr_year: 2024,
        journal_name: `${TEST_PREFIX} Clr B`,
        issn: "0105-0105",
      });
      // 注意：store.clear() 默认清空全表，测试中改为限定 WHERE。
      // 用 = OR = 避免 raw LIKE 触发 Zotero 7 binding 限制。
      const result = await store.clear(
        [
          { field: "journal_name", op: "eq", value: `${TEST_PREFIX} Clr A` },
          { field: "journal_name", op: "eq", value: `${TEST_PREFIX} Clr B` },
        ],
        "or",
      );
      expect(result.deleted).to.equal(2);
    });

    it("exportData returns JSON with year metadata", async function () {
      const store = await getStore();
      await store.insert({
        jcr_year: 2024,
        journal_name: `${TEST_PREFIX} Exp A`,
        issn: "0106-0106",
        jif: 1.0,
      });
      const result = await store.exportData({
        year: 2024,
        format: "json",
        filters: [
          { field: "journal_name", op: "eq", value: `${TEST_PREFIX} Exp A` },
        ],
      });
      expect(result.format).to.equal("json");
      expect(result.year).to.equal(2024);
      expect(result.count).to.be.at.least(1);
      const parsed = JSON.parse(result.content);
      expect(parsed.year).to.equal(2024);
      expect(Array.isArray(parsed.data)).to.equal(true);
    });

    it("dryRunImport classifies rows correctly", async function () {
      const store = await getStore();
      await store.insert({
        jcr_year: 2024,
        journal_name: `${TEST_PREFIX} Dry Exist`,
        issn: "0107-0107",
        jif: 1.0,
      });
      const report = await store.dryRunImport([
        {
          jcr_year: 2024,
          journal_name: `${TEST_PREFIX} Dry New`,
          issn: "0108-0108",
          jif: 1.0,
        },
        {
          jcr_year: 2024,
          journal_name: `${TEST_PREFIX} Dry Exist`,
          issn: "0107-0107",
          jif: 1.0,
        },
      ]);
      expect(report.insertCount).to.equal(1);
      expect(report.noopCount).to.equal(1);
    });

    it("importRows bulk-inserts rows", async function () {
      const store = await getStore();
      const result = await store.importRows([
        {
          jcr_year: 2024,
          journal_name: `${TEST_PREFIX} ImpA`,
          issn: "0109-0109",
          jif: 1.0,
        },
        {
          jcr_year: 2024,
          journal_name: `${TEST_PREFIX} ImpB`,
          issn: "0110-0110",
          jif: 2.0,
        },
      ]);
      expect(result.inserted).to.equal(2);
    });

    it("batchLookupByIssn returns Map keyed by both issn and eissn", async function () {
      const store = await getStore();
      await store.insert({
        jcr_year: 2024,
        journal_name: `${TEST_PREFIX} Batch A`,
        issn: "02000200",
        eissn: "02000201",
        jif: 5.5,
        jif_quartile: "Q1",
      });
      const map = await store.batchLookupByIssn(["0200-0200"]);
      expect(map.has("02000200")).to.equal(true);
      expect(map.has("02000201")).to.equal(true);
      const rec = map.get("02000200");
      expect(rec.jif).to.equal(5.5);
      expect(rec.jif_quartile).to.equal("Q1");
    });

    it("batchLookupByIssn normalizes hyphens and case", async function () {
      const store = await getStore();
      await store.insert({
        jcr_year: 2024,
        journal_name: `${TEST_PREFIX} Batch Norm`,
        issn: "02000202",
        jif: 2.0,
      });
      const map = await store.batchLookupByIssn(["0200-0202"]);
      expect(map.has("02000202")).to.equal(true);
    });

    it("batchLookupByIssn returns empty Map for empty input", async function () {
      const store = await getStore();
      const map = await store.batchLookupByIssn([]);
      expect(map.size).to.equal(0);
    });
  });

  describe("CASSStore new API", function () {
    this.timeout(30000);

    const TEST_PREFIX = `TestStoreAPI-CASS-${RUN_SUFFIX}`;

    beforeEach(async function () {
      try {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_cass_quartiles WHERE journal_name LIKE ?`,
          [`${TEST_PREFIX}%`],
        );
      } catch (e) {
        // Gecko test env may swallow errors — log so cleanup failures surface.
        Zotero.debug(`[Leadero test] CASS beforeEach cleanup error: ${e}`);
      }
    });

    async function getStore() {
      return (await Zotero.Leadero.testAccess.getStores()).cassStore;
    }

    it("insert adds a new record", async function () {
      const store = await getStore();
      const result = await store.insert({
        cass_year: 2025,
        journal_name: `${TEST_PREFIX} Ins A`,
        issn: "0200-0200",
        major_category: "Biology",
        major_quartile: 1,
      });
      expect(result.status).to.equal("inserted");
    });

    it("insert returns already-exists when key conflicts", async function () {
      const store = await getStore();
      await store.insert({
        cass_year: 2025,
        journal_name: `${TEST_PREFIX} Ins B`,
        issn: "0201-0201",
        major_category: "Biology",
        major_quartile: 1,
      });
      const result = await store.insert({
        cass_year: 2025,
        journal_name: `${TEST_PREFIX} Ins B`,
        issn: "0201-0201",
        major_category: "Biology",
        major_quartile: 4,
      });
      expect(result.status).to.equal("already-exists");
    });

    it("updateByKey modifies content", async function () {
      const store = await getStore();
      await store.insert({
        cass_year: 2025,
        journal_name: `${TEST_PREFIX} Upd A`,
        issn: "0202-0202",
        major_category: "Biology",
        major_quartile: 1,
      });
      const result = await store.updateByKey(
        { cass_year: 2025, journal_name: `${TEST_PREFIX} Upd A` },
        { major_quartile: 2 },
      );
      expect(result.status).to.equal("updated");
    });

    it("deleteByKey removes the record", async function () {
      const store = await getStore();
      await store.insert({
        cass_year: 2025,
        journal_name: `${TEST_PREFIX} Del A`,
        issn: "0203-0203",
        major_category: "Biology",
        major_quartile: 1,
      });
      const result = await store.deleteByKey({
        cass_year: 2025,
        journal_name: `${TEST_PREFIX} Del A`,
      });
      expect(result.status).to.equal("deleted");
    });

    it("clear removes all rows and returns count (WHERE-scoped to test data)", async function () {
      const store = await getStore();
      await store.insert({
        cass_year: 2025,
        journal_name: `${TEST_PREFIX} Clr A`,
        issn: "0204-0204",
        major_category: "Biology",
        major_quartile: 1,
      });
      await store.insert({
        cass_year: 2025,
        journal_name: `${TEST_PREFIX} Clr B`,
        issn: "0205-0205",
        major_category: "Biology",
        major_quartile: 1,
      });
      const result = await store.clear(
        [
          { field: "journal_name", op: "eq", value: `${TEST_PREFIX} Clr A` },
          { field: "journal_name", op: "eq", value: `${TEST_PREFIX} Clr B` },
        ],
        "or",
      );
      expect(result.deleted).to.equal(2);
    });

    it("exportData returns JSON with year metadata", async function () {
      const store = await getStore();
      await store.insert({
        cass_year: 2025,
        journal_name: `${TEST_PREFIX} Exp A`,
        issn: "0206-0206",
        major_category: "Biology",
        major_quartile: 1,
      });
      const result = await store.exportData({
        year: 2025,
        format: "json",
        filters: [
          { field: "journal_name", op: "eq", value: `${TEST_PREFIX} Exp A` },
        ],
      });
      expect(result.format).to.equal("json");
      expect(result.year).to.equal(2025);
      expect(result.count).to.be.at.least(1);
      const parsed = JSON.parse(result.content);
      expect(parsed.year).to.equal(2025);
      expect(Array.isArray(parsed.data)).to.equal(true);
    });

    it("dryRunImport classifies rows correctly", async function () {
      const store = await getStore();
      await store.insert({
        cass_year: 2025,
        journal_name: `${TEST_PREFIX} Dry Exist`,
        issn: "0207-0207",
        major_category: "Biology",
        major_quartile: 1,
      });
      const report = await store.dryRunImport([
        {
          cass_year: 2025,
          journal_name: `${TEST_PREFIX} Dry New`,
          issn: "0208-0208",
          major_category: "Biology",
          major_quartile: 1,
        },
        {
          cass_year: 2025,
          journal_name: `${TEST_PREFIX} Dry Exist`,
          issn: "0207-0207",
          major_category: "Biology",
          major_quartile: 1,
        },
      ]);
      expect(report.insertCount).to.equal(1);
      expect(report.noopCount).to.equal(1);
    });

    it("importRows bulk-inserts rows", async function () {
      const store = await getStore();
      const result = await store.importRows([
        {
          cass_year: 2025,
          journal_name: `${TEST_PREFIX} ImpA`,
          issn: "0209-0209",
          major_category: "Biology",
          major_quartile: 1,
        },
        {
          cass_year: 2025,
          journal_name: `${TEST_PREFIX} ImpB`,
          issn: "0210-0210",
          major_category: "Biology",
          major_quartile: 2,
        },
      ]);
      expect(result.inserted).to.equal(2);
    });

    it("batchLookupByIssn returns Map with cass fields keyed by issn/eissn", async function () {
      const cassStore = (await Zotero.Leadero.testAccess.getStores()).cassStore;
      await cassStore.insert({
        cass_year: 2025,
        journal_name: `${TEST_PREFIX} Cass Batch`,
        issn: "02000300",
        eissn: "02000301",
        major_category: "测试类",
        major_quartile: 1,
        is_top: 1,
      });
      const map = await cassStore.batchLookupByIssn(["0200-0300"]);
      expect(map.has("02000300")).to.equal(true);
      expect(map.has("02000301")).to.equal(true);
      const rec = map.get("02000300");
      expect(rec.major_quartile).to.equal(1);
      expect(rec.major_category).to.equal("测试类");
      expect(rec.is_top).to.equal(true);
    });

    it("batchLookupByIssn returns empty Map for empty input", async function () {
      const cassStore = (await Zotero.Leadero.testAccess.getStores()).cassStore;
      const map = await cassStore.batchLookupByIssn([]);
      expect(map.size).to.equal(0);
    });
  });

  describe("WarningListStore new API", function () {
    this.timeout(30000);

    const TEST_PREFIX = `TestStoreAPI-Warn-${RUN_SUFFIX}`;

    beforeEach(async function () {
      try {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_journal_warnings WHERE journal_name LIKE ?`,
          [`${TEST_PREFIX}%`],
        );
      } catch (e) {
        // Gecko test env may swallow errors — log so cleanup failures surface.
        Zotero.debug(`[Leadero test] Warning beforeEach cleanup error: ${e}`);
      }
    });

    async function getStore() {
      return (await Zotero.Leadero.testAccess.getStores()).warningStore;
    }

    it("insert adds a new record", async function () {
      const store = await getStore();
      const result = await store.insert({
        journal_name: `${TEST_PREFIX} Ins A`,
        warning_year: 2025,
        warning_level: "High",
      });
      expect(result.status).to.equal("inserted");
    });

    it("insert returns already-exists when key conflicts", async function () {
      const store = await getStore();
      await store.insert({
        journal_name: `${TEST_PREFIX} Ins B`,
        warning_year: 2025,
        warning_level: "High",
      });
      const result = await store.insert({
        journal_name: `${TEST_PREFIX} Ins B`,
        warning_year: 2025,
        warning_level: "Medium",
      });
      expect(result.status).to.equal("already-exists");
    });

    it("updateByKey modifies content", async function () {
      const store = await getStore();
      await store.insert({
        journal_name: `${TEST_PREFIX} Upd A`,
        warning_year: 2025,
        warning_level: "High",
      });
      const result = await store.updateByKey(
        { journal_name: `${TEST_PREFIX} Upd A`, warning_year: 2025 },
        { warning_level: "Medium" },
      );
      expect(result.status).to.equal("updated");
    });

    it("deleteByKey removes the record", async function () {
      const store = await getStore();
      await store.insert({
        journal_name: `${TEST_PREFIX} Del A`,
        warning_year: 2025,
        warning_level: "High",
      });
      const result = await store.deleteByKey({
        journal_name: `${TEST_PREFIX} Del A`,
        warning_year: 2025,
      });
      expect(result.status).to.equal("deleted");
    });

    it("clear removes all rows and returns count (WHERE-scoped to test data)", async function () {
      const store = await getStore();
      await store.insert({
        journal_name: `${TEST_PREFIX} Clr A`,
        warning_year: 2025,
        warning_level: "High",
      });
      await store.insert({
        journal_name: `${TEST_PREFIX} Clr B`,
        warning_year: 2025,
        warning_level: "High",
      });
      // 注意：store.clear() 默认清空全表，测试中改为限定 WHERE
      const result = await store.clear(
        [
          { field: "journal_name", op: "eq", value: `${TEST_PREFIX} Clr A` },
          { field: "journal_name", op: "eq", value: `${TEST_PREFIX} Clr B` },
        ],
        "or",
      );
      expect(result.deleted).to.equal(2);
    });

    it("exportData returns JSON with year metadata", async function () {
      const store = await getStore();
      await store.insert({
        journal_name: `${TEST_PREFIX} Exp A`,
        warning_year: 2025,
        warning_level: "High",
      });
      const result = await store.exportData({
        year: 2025,
        format: "json",
        filters: [
          { field: "journal_name", op: "eq", value: `${TEST_PREFIX} Exp A` },
        ],
      });
      expect(result.format).to.equal("json");
      expect(result.year).to.equal(2025);
      expect(result.count).to.be.at.least(1);
      const parsed = JSON.parse(result.content);
      expect(parsed.year).to.equal(2025);
      expect(Array.isArray(parsed.data)).to.equal(true);
    });

    it("exportData returns CSV with rows", async function () {
      const store = await getStore();
      await store.insert({
        journal_name: `${TEST_PREFIX} ExpCsv A`,
        warning_year: 2025,
        warning_level: "High",
      });
      const result = await store.exportData({
        format: "csv",
        filters: [
          { field: "journal_name", op: "eq", value: `${TEST_PREFIX} ExpCsv A` },
        ],
      });
      expect(result.format).to.equal("csv");
      expect(result.count).to.be.at.least(1);
      const lines = result.content.split("\n");
      expect(lines[0]).to.include("journal_name");
      expect(lines[1]).to.include(`${TEST_PREFIX} ExpCsv A`);
    });

    it("dryRunImport classifies rows correctly", async function () {
      const store = await getStore();
      await store.insert({
        journal_name: `${TEST_PREFIX} Dry Exist`,
        warning_year: 2025,
        warning_level: "High",
      });
      const report = await store.dryRunImport([
        {
          journal_name: `${TEST_PREFIX} Dry New`,
          warning_year: 2025,
          warning_level: "High",
        },
        {
          journal_name: `${TEST_PREFIX} Dry Exist`,
          warning_year: 2025,
          warning_level: "High",
        },
      ]);
      expect(report.insertCount).to.equal(1);
      expect(report.noopCount).to.equal(1);
    });

    it("importRows bulk-inserts rows", async function () {
      const store = await getStore();
      const result = await store.importRows([
        {
          journal_name: `${TEST_PREFIX} ImpA`,
          warning_year: 2025,
          warning_level: "High",
        },
        {
          journal_name: `${TEST_PREFIX} ImpB`,
          warning_year: 2025,
          warning_level: "Medium",
        },
      ]);
      expect(result.inserted).to.equal(2);
    });
  });

  describe("BeallsListStore new API", function () {
    this.timeout(30000);

    const BEALLS_PREFIX = `TestBealls-${RUN_SUFFIX}`;

    beforeEach(async function () {
      try {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_bealls_journals WHERE journal_name LIKE ?`,
          [`${BEALLS_PREFIX}%`],
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_bealls_publishers WHERE publisher_name LIKE ?`,
          [`${BEALLS_PREFIX}%`],
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_bealls_metrics WHERE metric_name LIKE ?`,
          [`${BEALLS_PREFIX}%`],
        );
      } catch (e) {
        // Gecko test env may swallow errors — log so cleanup failures surface.
        Zotero.debug(`[Leadero test] Bealls beforeEach cleanup error: ${e}`);
      }
    });

    async function getStore() {
      return (await Zotero.Leadero.testAccess.getStores()).beallsStore;
    }

    it("insert(table, record) works for each table", async function () {
      const store = await getStore();

      const j = await store.insert("journals", {
        journal_name: `${BEALLS_PREFIX} J1`,
        journal_url: "http://x",
        category: "standalone",
      });
      expect(j.status).to.equal("inserted");

      const p = await store.insert("publishers", {
        publisher_name: `${BEALLS_PREFIX} P1`,
        publisher_url: "http://y",
      });
      expect(p.status).to.equal("inserted");

      const m = await store.insert("metrics", {
        metric_name: `${BEALLS_PREFIX} M1`,
        metric_url: "http://z",
      });
      expect(m.status).to.equal("inserted");
    });

    it("clear(table) only clears one table", async function () {
      const store = await getStore();
      await store.insert("journals", {
        journal_name: `${BEALLS_PREFIX} J2`,
        category: "standalone",
      });
      await store.insert("publishers", {
        publisher_name: `${BEALLS_PREFIX} P2`,
      });

      const result = await store.clear("journals", [
        { field: "journal_name", op: "eq", value: `${BEALLS_PREFIX} J2` },
      ]);
      expect(result.deleted).to.equal(1);

      // publishers should be untouched
      const pubs = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_bealls_publishers WHERE publisher_name LIKE ?`,
        [`${BEALLS_PREFIX}%`],
      );
      expect(pubs.length).to.equal(1);
    });

    it("clearAll clears all three tables", async function () {
      const store = await getStore();
      await store.insert("journals", {
        journal_name: `${BEALLS_PREFIX} J3`,
        category: "standalone",
      });
      await store.insert("publishers", {
        publisher_name: `${BEALLS_PREFIX} P3`,
      });
      await store.insert("metrics", { metric_name: `${BEALLS_PREFIX} M3` });

      const result = await store.clearAll({
        journalsFilters: [
          { field: "journal_name", op: "eq", value: `${BEALLS_PREFIX} J3` },
        ],
        publishersFilters: [
          { field: "publisher_name", op: "eq", value: `${BEALLS_PREFIX} P3` },
        ],
        metricsFilters: [
          { field: "metric_name", op: "eq", value: `${BEALLS_PREFIX} M3` },
        ],
      });
      expect(result.journals).to.equal(1);
      expect(result.publishers).to.equal(1);
      expect(result.metrics).to.equal(1);
    });
  });
}); // close top-level 'datasource stores (Plan 1)' describe
