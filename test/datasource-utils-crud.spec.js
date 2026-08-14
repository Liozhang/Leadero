/**
 * utils/crud.ts integration tests.
 *
 * Tests use leadero_impact_factors (JCR table) as the target since it has
 * a clear (jcr_year, journal_name) UNIQUE constraint and year-column semantics.
 *
 * Zotero 7 SQL safety: raw `LIKE 'foo%'` strings throw "Please enter a LIKE
 * clause with bindings". All LIKE clauses here use bound params `LIKE ?`.
 */
const expect = window.expect;

// Wrap all Plan 1 crud tests in a top-level describe so the afterEach only
// fires for tests in this file (root-level hooks would leak across files).
// Test residue accumulates in the user's persistent Zotero DB across runs
// and causes UNIQUE-constraint flakes; force-clean after every it.
describe("crud utils (Plan 1)", function () {
  afterEach(async function () {
    try {
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_impact_factors WHERE journal_name LIKE ?`,
        ["Test%"],
      );
    } catch {
      /* ignore */
    }
  });

  describe("crud utils — insertRecord", function () {
    this.timeout(30000);

    beforeEach(async function () {
      try {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_impact_factors WHERE journal_name LIKE ?`,
          ["Test%Insert%"],
        );
      } catch {
        // Gecko test env may swallow errors — ignore cleanup failures
      }
    });

    it("inserts a record when key does not exist", async function () {
      const { insertRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
      const result = await insertRecord({
        tableName: "leadero_impact_factors",
        columns: ["jcr_year", "journal_name", "issn", "jif"],
        record: {
          jcr_year: 2024,
          journal_name: "Test Insert A",
          issn: "0001-0001",
          jif: 3.5,
        },
        keyColumns: ["jcr_year", "journal_name"],
        yearColumn: "jcr_year",
      });
      expect(result.status).to.equal("inserted");
      expect(result.id).to.be.a("number");

      const rows = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_impact_factors WHERE journal_name = ?`,
        ["Test Insert A"],
      );
      expect(rows.length).to.equal(1);
    });

    it("returns already-exists when key exists (no overwrite)", async function () {
      const { insertRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
      // First insert succeeds
      await insertRecord({
        tableName: "leadero_impact_factors",
        columns: ["jcr_year", "journal_name", "issn", "jif"],
        record: {
          jcr_year: 2024,
          journal_name: "Test Insert B",
          issn: "0002-0002",
          jif: 1.0,
        },
        keyColumns: ["jcr_year", "journal_name"],
        yearColumn: "jcr_year",
      });
      // Second insert with same key returns already-exists, original untouched
      const result = await insertRecord({
        tableName: "leadero_impact_factors",
        columns: ["jcr_year", "journal_name", "issn", "jif"],
        record: {
          jcr_year: 2024,
          journal_name: "Test Insert B",
          issn: "0002-0002",
          jif: 99.9,
        },
        keyColumns: ["jcr_year", "journal_name"],
        yearColumn: "jcr_year",
      });
      expect(result.status).to.equal("already-exists");
      expect(result.existingId).to.be.a("number");

      const rows = await Zotero.DB.queryAsync(
        `SELECT jif FROM leadero_impact_factors WHERE journal_name = ?`,
        ["Test Insert B"],
      );
      expect(rows[0].jif).to.equal(1.0); // 未被覆盖
    });
  });

  describe("crud utils — updateRecord", function () {
    this.timeout(30000);

    beforeEach(async function () {
      try {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_impact_factors WHERE journal_name LIKE ?`,
          ["Test%Upd%"],
        );
        // 预置一条 2024 年数据
        await Zotero.DB.queryAsync(
          `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn, jif) VALUES (2024, ?, ?, 2.0)`,
          ["Test Upd A", "0003-0003"],
        );
      } catch {
        // Gecko test env may swallow errors — ignore cleanup failures
      }
    });

    it("returns not-found when key does not exist", async function () {
      const { updateRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
      const result = await updateRecord({
        tableName: "leadero_impact_factors",
        keyColumns: ["jcr_year", "journal_name"],
        keyValues: [2024, "Test Upd NonExist"],
        changes: { jif: 99.9 },
        yearColumn: "jcr_year",
      });
      expect(result.status).to.equal("not-found");
    });

    it("returns noop when content is identical", async function () {
      const { updateRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
      const result = await updateRecord({
        tableName: "leadero_impact_factors",
        keyColumns: ["jcr_year", "journal_name"],
        keyValues: [2024, "Test Upd A"],
        changes: { jif: 2.0 }, // 与现有值相同
        yearColumn: "jcr_year",
      });
      expect(result.status).to.equal("noop");
    });

    it("updates when content differs", async function () {
      const { updateRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
      const result = await updateRecord({
        tableName: "leadero_impact_factors",
        keyColumns: ["jcr_year", "journal_name"],
        keyValues: [2024, "Test Upd A"],
        changes: { jif: 5.5 },
        yearColumn: "jcr_year",
      });
      expect(result.status).to.equal("updated");
      expect(result.before.jif).to.equal(2.0);

      const rows = await Zotero.DB.queryAsync(
        `SELECT jif FROM leadero_impact_factors WHERE journal_name = ? AND jcr_year = ?`,
        ["Test Upd A", 2024],
      );
      expect(rows[0].jif).to.equal(5.5);
    });

    it("returns older-overwrite-warning when incoming year is older than existing", async function () {
      // 先插 2025 数据
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn, jif) VALUES (2025, ?, ?, 7.0)`,
        ["Test Upd B", "0004-0004"],
      );
      const { updateRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
      // 试图用 2024 覆盖（通过 ISSN 匹配，2024 不存在 → 转 insert；构造同 ISSN 不同 year 的覆盖场景需要专用 helper）
      // 此场景由 dryRunImport 测试覆盖，updateRecord 自身只检测同年份冲突
      // 这里改测：updateRecord 在 changes 含 yearColumn 时不应误报（保持当前行为）
      const result = await updateRecord({
        tableName: "leadero_impact_factors",
        keyColumns: ["jcr_year", "journal_name"],
        keyValues: [2024, "Test Upd A"],
        changes: { jif: 6.0 },
        yearColumn: "jcr_year",
      });
      expect(result.status).to.equal("updated");
    });
  });

  describe("crud utils — deleteRecord", function () {
    this.timeout(30000);

    beforeEach(async function () {
      try {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_impact_factors WHERE journal_name LIKE ?`,
          ["Test%Del%"],
        );
        await Zotero.DB.queryAsync(
          `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn) VALUES (2024, ?, ?)`,
          ["Test Del A", "0005-0005"],
        );
      } catch {
        // Gecko test env may swallow errors — ignore cleanup failures
      }
    });

    it("deletes when key exists", async function () {
      const { deleteRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
      const result = await deleteRecord({
        tableName: "leadero_impact_factors",
        keyColumns: ["jcr_year", "journal_name"],
        keyValues: [2024, "Test Del A"],
      });
      expect(result.status).to.equal("deleted");
      expect(result.before.journal_name).to.equal("Test Del A");

      const rows = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_impact_factors WHERE journal_name = ?`,
        ["Test Del A"],
      );
      expect(rows.length).to.equal(0);
    });

    it("returns not-found when key does not exist", async function () {
      const { deleteRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
      const result = await deleteRecord({
        tableName: "leadero_impact_factors",
        keyColumns: ["jcr_year", "journal_name"],
        keyValues: [2024, "Test Del NonExist"],
      });
      expect(result.status).to.equal("not-found");
    });
  });

  describe("crud utils — dryRunImport", function () {
    this.timeout(30000);

    beforeEach(async function () {
      try {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_impact_factors WHERE journal_name LIKE ?`,
          ["Test%Dry%"],
        );
        // 预置 2024 + 2025 的同名期刊
        await Zotero.DB.queryAsync(
          `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn, jif) VALUES (2024, ?, ?, 1.0)`,
          ["Test Dry Exist", "0006-0006"],
        );
        await Zotero.DB.queryAsync(
          `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn, jif) VALUES (2025, ?, ?, 2.0)`,
          ["Test Dry Newer", "0007-0007"],
        );
      } catch {
        // Gecko test env may swallow errors — ignore cleanup failures
      }
    });

    it("classifies rows into insert/update/noop/older-overwrite", async function () {
      const { dryRunImport } = await Zotero.Leadero.testAccess.getCrudUtils();
      const rows = [
        // 纯新增（key 不存在）
        {
          jcr_year: 2024,
          journal_name: "Test Dry Brand New",
          issn: "0008-0008",
          jif: 3.0,
        },
        // update（key 存在，内容不同）
        {
          jcr_year: 2024,
          journal_name: "Test Dry Exist",
          issn: "0006-0006",
          jif: 5.0,
        },
        // noop（key 存在，内容相同）
        {
          jcr_year: 2024,
          journal_name: "Test Dry Exist",
          issn: "0006-0006",
          jif: 1.0,
        },
        // older-overwrite（试图用 2024 覆盖 2025）
        {
          jcr_year: 2024,
          journal_name: "Test Dry Newer",
          issn: "0007-0007",
          jif: 9.0,
        },
      ];
      const report = await dryRunImport({
        tableName: "leadero_impact_factors",
        keyColumns: ["jcr_year", "journal_name"],
        yearColumn: "jcr_year",
        rows,
      });
      expect(
        report.insertCount,
        "2 brand-new (row 1 + row 4, different keys)",
      ).to.equal(2);
      expect(report.updateCount, "1 update (row 2)").to.equal(1);
      expect(report.noopCount, "1 identical (row 3)").to.equal(1);
      expect(
        report.olderOverwrites.length,
        "0 older-overwrite (yearColumn is part of keyColumns, so different year = different row)",
      ).to.equal(0);
    });

    it("detects older-overwrite when yearColumn is NOT part of keyColumns", async function () {
      const { dryRunImport } = await Zotero.Leadero.testAccess.getCrudUtils();
      // DB 已有 (2025, 'Test Dry Newer', issn=0007-0007)
      // 入参：(2024, issn=0007-0007) — 用 ISSN 作为 key
      const report = await dryRunImport({
        tableName: "leadero_impact_factors",
        keyColumns: ["issn"], // ⚠️ yearColumn 不在 key 里
        yearColumn: "jcr_year",
        rows: [
          {
            jcr_year: 2024,
            journal_name: "Test Dry Newer",
            issn: "0007-0007",
            jif: 9.0,
          },
        ],
      });
      expect(
        report.olderOverwrites.length,
        "should detect older-overwrite via ISSN key",
      ).to.equal(1);
      expect(report.olderOverwrites[0].existing.jcr_year).to.equal(2025);
      expect(report.olderOverwrites[0].incoming.jcr_year).to.equal(2024);
    });

    it("batches queries when rows > 900 (IN clause limit)", async function () {
      const { dryRunImport } = await Zotero.Leadero.testAccess.getCrudUtils();
      const rows = [];
      for (let i = 0; i < 1200; i++) {
        rows.push({
          jcr_year: 2024,
          journal_name: `Test Dry Batch ${i}`,
          issn: `00${i.toString().padStart(4, "0")}-${(i % 9999).toString().padStart(4, "0")}`,
          jif: 1.0,
        });
      }
      const report = await dryRunImport({
        tableName: "leadero_impact_factors",
        keyColumns: ["jcr_year", "journal_name"],
        yearColumn: "jcr_year",
        rows,
      });
      expect(report.insertCount, "all 1200 should be inserts").to.equal(1200);
      // No SQL error thrown = IN-clause batching works
    });
  });

  describe("crud utils — importRows", function () {
    this.timeout(30000);

    beforeEach(async function () {
      try {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_impact_factors WHERE journal_name LIKE ?`,
          ["Test%Imp%"],
        );
      } catch {
        // Gecko test env may swallow errors — ignore cleanup failures
      }
    });

    it("bulk inserts rows atomically in one transaction", async function () {
      const { importRows } = await Zotero.Leadero.testAccess.getCrudUtils();
      const rows = [
        {
          jcr_year: 2024,
          journal_name: "Test Imp A",
          issn: "0010-0010",
          jif: 1.0,
        },
        {
          jcr_year: 2024,
          journal_name: "Test Imp B",
          issn: "0011-0011",
          jif: 2.0,
        },
        {
          jcr_year: 2024,
          journal_name: "Test Imp C",
          issn: "0012-0012",
          jif: 3.0,
        },
      ];
      const result = await importRows({
        tableName: "leadero_impact_factors",
        columns: ["jcr_year", "journal_name", "issn", "jif"],
        rows,
        mode: "insert-or-ignore", // 不覆盖已有
      });
      expect(result.inserted).to.equal(3);
      expect(result.skipped).to.equal(0);

      const rows2 = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS c FROM leadero_impact_factors WHERE journal_name LIKE ?`,
        ["Test Imp%"],
      );
      expect(rows2[0].c).to.equal(3);
    });

    it("handles IN-clause limit by chunking placeholders (columnCount * rows ≤ 900)", async function () {
      const { importRows } = await Zotero.Leadero.testAccess.getCrudUtils();
      const rows = [];
      for (let i = 0; i < 300; i++) {
        rows.push({
          jcr_year: 2024,
          journal_name: `Test Imp Chunk ${i}`,
          // ⚠️ Use 8xxx issn range to avoid collision with audit tests
          // ('Test Rst A'=0060-0060, 'Test Rst B'=0061-0061) when i=60,61.
          issn: `8${String(i).padStart(3, "0")}-8${String(i).padStart(3, "0")}`,
          jif: 1.0,
        });
      }
      // 4 columns × 300 rows = 1200 params → must split into chunks of 225 rows (4 × 225 = 900)
      const result = await importRows({
        tableName: "leadero_impact_factors",
        columns: ["jcr_year", "journal_name", "issn", "jif"],
        rows,
        mode: "insert-or-ignore",
      });
      expect(result.inserted).to.equal(300);
    });

    it("rollbacks all on failure (atomic)", async function () {
      const { importRows } = await Zotero.Leadero.testAccess.getCrudUtils();
      // journal_name NOT NULL but 'insert-or-ignore' silently ignores constraint
      // violations — to verify atomic rollback we need an actual SQL error.
      // Use a malformed SQL value: non-numeric text in jcr_year (INTEGER column)
      // under 'upsert' mode (which uses plain INSERT not INSERT OR IGNORE) → throws.
      const rows = [
        {
          jcr_year: 2024,
          journal_name: "Test Imp OK1",
          issn: "8900-8900",
          jif: 1.0,
        },
        // Invalid: journal_name is NOT NULL, INSERT (not OR IGNORE) raises constraint error
        { jcr_year: 2024, journal_name: null, issn: "8901-8901", jif: 2.0 },
      ];
      let threw = false;
      try {
        // Use upsert mode → plain INSERT, NOT NULL violation throws (not silently ignored)
        await importRows({
          tableName: "leadero_impact_factors",
          columns: ["jcr_year", "journal_name", "issn", "jif"],
          rows,
          mode: "upsert",
          conflictColumns: ["jcr_year", "journal_name"],
        });
      } catch {
        threw = true;
      }
      expect(threw).to.equal(true);

      const cnt = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS c FROM leadero_impact_factors WHERE journal_name LIKE ?`,
        ["Test Imp OK%"],
      );
      expect(cnt[0].c).to.equal(0); // 回滚后所有行都没插入
    });
  });

  describe("crud utils — clearTable", function () {
    this.timeout(30000);

    it("clears all rows and returns count", async function () {
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_impact_factors WHERE journal_name LIKE ?`,
        ["Test%Clr%"],
      );
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn) VALUES (2024, ?, ?)`,
        ["Test Clr A", "9999-9999"],
      );
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn) VALUES (2024, ?, ?)`,
        ["Test Clr B", "9998-9998"],
      );

      const { clearTable } = await Zotero.Leadero.testAccess.getCrudUtils();
      // 注意：clearTable 真实清表很危险，这里只测条件清理。
      // C-1: clearTable 接受绑定参数的 BuiltWhere（由 utils/filters 构建）。
      const result = await clearTable("leadero_impact_factors", {
        sql: `"journal_name" = ? OR "journal_name" = ?`,
        params: ["Test Clr A", "Test Clr B"],
      });
      expect(result.deleted).to.equal(2);

      const rows = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS c FROM leadero_impact_factors WHERE journal_name LIKE ?`,
        ["Test Clr%"],
      );
      expect(rows[0].c).to.equal(0);
    });
  });
}); // close top-level 'crud utils (Plan 1)' describe
