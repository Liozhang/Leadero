/**
 * planStore + DatasourceManagerSession unit tests.
 */
const expect = window.expect;

describe("planStore", function () {
  this.timeout(5000);

  it("stores and retrieves a plan within TTL", async function () {
    const { savePlan, getPlan } =
      await Zotero.Leadero.testAccess.getPlanStore();
    const token = await savePlan({
      rows: [{ x: 1 }],
      plan: {
        insertCount: 1,
        updateCount: 0,
        noopCount: 0,
        olderOverwrites: [],
      },
    });
    expect(token).to.be.a("string");
    const retrieved = await getPlan(token);
    expect(retrieved).to.exist;
    expect(retrieved.plan.insertCount).to.equal(1);
  });

  it("returns null for expired token", async function () {
    const { savePlan, getPlan } =
      await Zotero.Leadero.testAccess.getPlanStore();
    const token = await savePlan({ rows: [], plan: {} }, 0); // TTL = 0ms
    await new Promise((r) => setTimeout(r, 10));
    const retrieved = await getPlan(token);
    expect(retrieved).to.equal(null);
  });

  it("evicts oldest when map exceeds MAX_ENTRIES", async function () {
    const { savePlan, getPlan, _resetForTest } =
      await Zotero.Leadero.testAccess.getPlanStore();
    _resetForTest();
    const tokens = [];
    for (let i = 0; i < 1100; i++) {
      // MAX_ENTRIES = 1000
      tokens.push(await savePlan({ rows: [], plan: { i } }));
    }
    const first = await getPlan(tokens[0]);
    expect(first).to.equal(null); // 最旧的被 evict
    const last = await getPlan(tokens[1099]);
    expect(last).to.exist;
  });
});

describe("DatasourceManagerSession", function () {
  this.timeout(5000);

  it("tracks session-scoped approvals", async function () {
    const { DatasourceManagerSession } =
      await Zotero.Leadero.testAccess.getSessionClass();
    const session = new DatasourceManagerSession("test-session");
    expect(session.isApproved("jcr", "update")).to.equal(false);
    session.approve("jcr", "update", "session");
    expect(session.isApproved("jcr", "update")).to.equal(true);
    expect(session.isApproved("cass", "update")).to.equal(false); // 不同域不豁免
    expect(session.isApproved("jcr", "delete")).to.equal(false); // 不同 op 不豁免
  });

  it("clear / clear-all / older-overwrite never approved by session scope", async function () {
    const { DatasourceManagerSession } =
      await Zotero.Leadero.testAccess.getSessionClass();
    const session = new DatasourceManagerSession("test-session");
    session.approve("jcr", "clear", "session"); // 即使调了
    expect(session.isApproved("jcr", "clear")).to.equal(false); // 仍 false
  });
});

/**
 * datasource-manager agent integration tests (Plan 3 Task 13).
 *
 * Covers five integration concerns that unit tests above cannot reach:
 *  1. Preset is registered and retrievable from the live AgentRouter
 *  2. Main agent phase whitelist exposes the 4 shared query tools but NOT the
 *     write tools (writes are sub-agent-only)
 *  3. planToken round-trip: jcr-dry-run returns a token, jcr-import-rows
 *     consumes it and writes an audit entry
 *  4. clear always emits a snapshot + an audit log entry
 *  5. SUB_AGENT_DISALLOWED_TOOLS blocks the `agent` tool (recursion guard)
 *
 * SQL safety: Zotero 7 rejects raw `LIKE 'foo%'` literals with
 * "Please enter a LIKE clause with bindings". All LIKE clauses below use bound
 * params (`LIKE ?`) — same convention as datasource-utils-crud.spec.js.
 *
 * beforeEach uses try/catch to swallow cleanup errors (mirrors
 * protocol-pipeline-crud.spec.js pattern): Gecko test env can leave the table
 * in a state where the DELETE throws (e.g. concurrent test aborted mid-way),
 * and we do not want a cleanup failure to mask the actual assertion.
 */
describe("datasource-manager agent integration", function () {
  this.timeout(60000);

  const TEST_PREFIX_AGENT = "TestAgent%";
  const TEST_PREFIX_CLEAR = "TestClr%";

  beforeEach(async function () {
    try {
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_impact_factors WHERE journal_name LIKE ? OR journal_name LIKE ?`,
        [TEST_PREFIX_AGENT, TEST_PREFIX_CLEAR],
      );
    } catch {
      /* ignore cleanup errors */
    }
  });

  it("agent is registered and retrievable", async function () {
    const router = Zotero.Leadero.testAccess.getAgentRouter();
    const cfg = router.getAgent("datasource-manager");
    expect(cfg, "datasource-manager preset should be registered").to.exist;
    expect(cfg.id).to.equal("datasource-manager");
    expect(cfg.level).to.equal("preset");
    expect(cfg.soulId).to.equal("datasource-manager-soul");
    // 4 query + 7 jcr + 7 cass + 7 warning + 16 bealls + 2 audit = 43
    // Use at-least-40 to tolerate future tweaks without churn.
    expect((cfg.tools ?? []).length).to.be.at.least(40);
  });

  it("main agent phase whitelist includes 4 query tools and excludes writes", async function () {
    const { toolsForPhase } =
      Zotero.Leadero.testAccess.getPipelineToolRegistry();
    const exploration = toolsForPhase("exploration");
    expect(exploration).to.include("jcr-query");
    expect(exploration).to.include("cass-query");
    expect(exploration).to.include("bealls-query");
    expect(exploration).to.include("warning-query");
    // Writes must NOT leak to the main agent — they live behind the
    // datasource-manager sub-agent's allowedTools.
    expect(exploration).to.not.include("jcr-insert");
    expect(exploration).to.not.include("jcr-clear");
    expect(exploration).to.not.include("bealls-clear-all");
  });

  it("jcr-dry-run + jcr-import-rows planToken flow", async function () {
    const { jcrDryRun, jcrImportRows, listAuditLog } =
      Zotero.Leadero.testAccess.getDatasourceWriteTools();

    // 1. dry-run classifies 2 brand-new rows → both inserts.
    const dr = await jcrDryRun({
      rows: [
        {
          jcr_year: 2024,
          journal_name: "TestAgent A",
          issn: "0500-0500",
          jif: 1.0,
        },
        {
          jcr_year: 2024,
          journal_name: "TestAgent B",
          issn: "0501-0501",
          jif: 2.0,
        },
      ],
    });
    expect(dr.success).to.equal(true);
    expect(
      dr.report.insertCount,
      "both rows should be classified as inserts",
    ).to.equal(2);
    expect(dr.planToken).to.be.a("string");

    // 2. Execute via planToken (no rows passed — must reuse dry-run payload).
    const imp = await jcrImportRows({
      planToken: dr.planToken,
      agentId: "test-agent",
    });
    expect(imp.success).to.equal(true);
    expect(imp.inserted, "both rows actually inserted").to.equal(2);
    expect(imp.snapshotId, "import must produce a snapshot id").to.be.a(
      "number",
    );

    // 3. Verify the rows landed in the table.
    const inserted = await Zotero.Leadero.testAccess.queryPlain(
      `SELECT journal_name FROM leadero_impact_factors WHERE journal_name LIKE ?`,
      [TEST_PREFIX_AGENT],
    );
    expect(inserted.length).to.equal(2);

    // 4. Verify the audit log recorded the import with the matching snapshot.
    const logResult = await listAuditLog({
      tableName: "leadero_impact_factors",
      operation: "import",
      limit: 20,
    });
    expect(logResult.success).to.equal(true);
    const importEntry = logResult.entries.find(
      (e) => e.snapshot_id === imp.snapshotId,
    );
    expect(importEntry, "audit log must reference the import snapshot").to
      .exist;
    expect(importEntry.operation).to.equal("import");
    expect(importEntry.affected_count).to.equal(2);

    // 5. planToken re-use after consumption is allowed (TTL-based, not one-shot),
    //    but rows already inserted become no-ops at the DB layer. Verify the
    //    token is still retrievable rather than silently evicted.
    const imp2 = await jcrImportRows({
      planToken: dr.planToken,
      agentId: "test-agent",
    });
    expect(imp2.success).to.equal(true);
  });

  it("clear always triggers snapshot + audit", async function () {
    const { jcrClear, listAuditLog, restoreSnapshot } =
      Zotero.Leadero.testAccess.getDatasourceWriteTools();

    // Seed exactly one row to clear.
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn) VALUES (?, ?, ?)`,
      [2024, "TestClr A", "0600-0600"],
    );

    // whereClause goes through clearTable() which does NOT support bound
    // params (raw string interpolation). Zotero 7 SQL safety rejects raw
    // LIKE literals, so use `=` equality on the literal journal name — same
    // convention as datasource-utils-crud.spec.js clearTable test.
    const result = await jcrClear({
      whereClause: `journal_name = 'TestClr A'`,
      agentId: "test-agent",
    });
    expect(result.success).to.equal(true);
    expect(result.deleted, "exactly the seeded row was deleted").to.equal(1);
    expect(result.snapshotId, "clear must always produce a snapshot").to.be.a(
      "number",
    );

    // Rows are gone.
    const after = await Zotero.Leadero.testAccess.queryPlain(
      `SELECT * FROM leadero_impact_factors WHERE journal_name LIKE ?`,
      [TEST_PREFIX_CLEAR],
    );
    expect(after.length, "clear removed all matching rows").to.equal(0);

    // Audit log entry was written for the clear.
    const logResult = await listAuditLog({
      tableName: "leadero_impact_factors",
      operation: "clear",
      limit: 20,
    });
    const clearEntry = logResult.entries.find(
      (e) => e.snapshot_id === result.snapshotId,
    );
    expect(clearEntry, "audit log must reference the clear snapshot").to.exist;
    expect(clearEntry.operation).to.equal("clear");
    expect(clearEntry.affected_count).to.equal(1);

    // The snapshot exists in the snapshots table (restoreSnapshot with a
    // post-clear full-table snapshot returns restored=0 — the snapshot captured
    // the post-clear empty table, which is the documented trade-off in
    // write-jcr.ts header). We assert the snapshot is at least addressable and
    // the restore completes without error.
    const restored = await restoreSnapshot({
      snapshotId: result.snapshotId,
      agentId: "test-agent",
    });
    expect(restored.success).to.equal(true);
    // Post-clear snapshot is empty → restore is a no-op on row count but must
    // not throw. This guards the "clear path produces a valid, restorable
    // snapshot id" contract.
    expect(restored.restored).to.be.a("number");
  });

  it("SUB_AGENT_DISALLOWED_TOOLS prevents recursion", async function () {
    const { SUB_AGENT_DISALLOWED_TOOLS } =
      Zotero.Leadero.testAccess.getSubAgentConstants();
    expect(
      SUB_AGENT_DISALLOWED_TOOLS.has("agent"),
      "`agent` tool must be in the disallowed set so sub-agents cannot recurse",
    ).to.equal(true);
  });

  // Regression: jcrClear snapshots the table AFTER store.clear runs, so the
  // snapshot captures an empty table and restoreSnapshot cannot bring back the
  // deleted rows. whereClause uses `journal_name = 'X' OR journal_name = 'Y'`
  // (raw LIKE is rejected by Zotero 7 SQL safety without bound params, and
  // store.clear does not accept bound params — same convention as the existing
  // `clear always triggers snapshot + audit` test above).
  it("REGRESSION: jcrClear + restoreSnapshot recovers deleted rows", async function () {
    const { jcrClear, restoreSnapshot } =
      Zotero.Leadero.testAccess.getDatasourceWriteTools();

    // Seed two rows scoped under a unique test prefix.
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn, jif) VALUES (?, ?, ?, ?)`,
      [2024, "TestClrRegress A", "0700-0700", 5.5],
    );
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn, jif) VALUES (?, ?, ?, ?)`,
      [2024, "TestClrRegress B", "0701-0701", 6.6],
    );

    try {
      // Sanity-check the seeded rows landed (guards against a beforeEach
      // cleanup leak or UNIQUE conflict swallowing an INSERT).
      const seeded = await Zotero.Leadero.testAccess.queryPlain(
        `SELECT journal_name FROM leadero_impact_factors WHERE journal_name LIKE ?`,
        ["TestClrRegress%"],
      );
      expect(seeded.length, "two rows seeded before clear").to.equal(2);

      // Clear only the two test rows via whereClause.
      const clearResult = await jcrClear({
        whereClause:
          "journal_name = 'TestClrRegress A' OR journal_name = 'TestClrRegress B'",
        agentId: "test-regress",
      });
      expect(clearResult.success).to.equal(true);
      expect(clearResult.deleted, "both seeded rows were deleted").to.equal(2);
      expect(clearResult.snapshotId).to.be.a("number");

      // Restore from the snapshot produced by clear.
      const restoreResult = await restoreSnapshot({
        snapshotId: clearResult.snapshotId,
        agentId: "test-regress",
      });
      expect(restoreResult.success).to.equal(true);

      // The two deleted rows must come back. If the snapshot was captured
      // post-clear (the bug), restored would be 0.
      const rows = await Zotero.Leadero.testAccess.queryPlain(
        `SELECT journal_name FROM leadero_impact_factors WHERE journal_name LIKE ?`,
        ["TestClrRegress%"],
      );
      expect(
        rows.length,
        "restoreSnapshot should recover rows deleted by clear",
      ).to.equal(2);
    } finally {
      // Always clean up so a failure does not leak rows into other tests.
      try {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_impact_factors WHERE journal_name LIKE ?`,
          ["TestClrRegress%"],
        );
      } catch {
        /* ignore cleanup errors */
      }
    }
  });
});
