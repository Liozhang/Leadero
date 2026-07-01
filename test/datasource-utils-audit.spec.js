/**
 * AuditSchema + audit/snapshot utils integration tests.
 */
const expect = window.expect;

describe('AuditSchema initialization', function () {
  this.timeout(30000);

  it('leadero_audit_log table exists with correct schema', async function () {
    const cols = await Zotero.DB.queryAsync(`PRAGMA table_info(leadero_audit_log)`);
    const byName = {};
    for (const c of cols) byName[c.name] = c;
    expect(byName.id, 'id column').to.exist;
    expect(byName.timestamp, 'timestamp column').to.exist;
    expect(byName.agent_id, 'agent_id column').to.exist;
    expect(byName.operation, 'operation column').to.exist;
    expect(byName.table_name, 'table_name column').to.exist;
    expect(byName.record_key, 'record_key column').to.exist;
    expect(byName.before, 'before column').to.exist;
    expect(byName.after, 'after column').to.exist;
    expect(byName.affected_count, 'affected_count column').to.exist;
    expect(byName.snapshot_id, 'snapshot_id column').to.exist;
  });

  it('leadero_datasource_snapshots table exists with correct schema', async function () {
    const cols = await Zotero.DB.queryAsync(`PRAGMA table_info(leadero_datasource_snapshots)`);
    const byName = {};
    for (const c of cols) byName[c.name] = c;
    expect(byName.id).to.exist;
    expect(byName.timestamp).to.exist;
    expect(byName.agent_id).to.exist;
    expect(byName.table_name).to.exist;
    expect(byName.reason).to.exist;
    expect(byName.row_count).to.exist;
    expect(byName.data).to.exist;
  });

  it('audit_log indices exist', async function () {
    const idx = await Zotero.DB.queryAsync(
      `SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='leadero_audit_log'`
    );
    const names = idx.map((r) => r.name);
    expect(names).to.include('idx_audit_log_ts');
    expect(names).to.include('idx_audit_log_table');
    expect(names).to.include('idx_audit_log_agent');
  });

  it('re-initialization is idempotent', async function () {
    const auditSchema = (await Zotero.Leadero.testAccess.getAuditSchema());
    await auditSchema.initialize();
    const cnt = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS c FROM sqlite_master WHERE type='table' AND name='leadero_audit_log'`
    );
    expect(cnt[0].c).to.equal(1);
  });
});

describe('audit utils — writeAuditLog', function () {
  this.timeout(30000);

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_audit_log WHERE agent_id = 'test-agent'`);
  });

  it('writes a log entry with all fields', async function () {
    const { writeAuditLog } = await Zotero.Leadero.testAccess.getAuditUtils();
    const id = await writeAuditLog({
      agentId: 'test-agent',
      operation: 'update',
      tableName: 'leadero_impact_factors',
      recordKey: JSON.stringify({ issn: '0001-0001' }),
      before: { jif: 1.0 },
      after: { jif: 2.0 },
      affectedCount: 1,
      snapshotId: null,
    });
    expect(id).to.be.a('number');

    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_audit_log WHERE id = ?`, [id]
    );
    expect(rows.length).to.equal(1);
    expect(rows[0].operation).to.equal('update');
    expect(rows[0].table_name).to.equal('leadero_impact_factors');
    expect(JSON.parse(rows[0].before).jif).to.equal(1.0);
    expect(JSON.parse(rows[0].after).jif).to.equal(2.0);
    expect(rows[0].affected_count).to.equal(1);
  });

  it('participates in caller transaction when tx passed', async function () {
    const { writeAuditLog } = await Zotero.Leadero.testAccess.getAuditUtils();
    let writtenId;
    await Zotero.DB.executeTransaction(async () => {
      writtenId = await writeAuditLog({
        agentId: 'test-agent',
        operation: 'insert',
        tableName: 'leadero_cass_quartiles',
        recordKey: '{}',
        before: null,
        after: { data: 'x' },
        affectedCount: 1,
        snapshotId: null,
      }, /* tx= */ true);  // 标记复用调用方事务
    });
    expect(writtenId).to.be.a('number');

    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_audit_log WHERE id = ?`, [writtenId]
    );
    expect(rows.length).to.equal(1);
  });
});

describe('audit utils — writeSnapshot', function () {
  this.timeout(30000);

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_datasource_snapshots WHERE agent_id = 'test-agent'`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'Test%Snap%'`);
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn) VALUES (2024, 'Test Snap A', '0050-0050')`
    );
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_impact_factors (jcr_year, journal_name, issn) VALUES (2024, 'Test Snap B', '0051-0051')`
    );
  });

  it('writes full-table snapshot when rows not passed', async function () {
    const { writeSnapshot } = await Zotero.Leadero.testAccess.getAuditUtils();
    const id = await writeSnapshot({
      tableName: 'leadero_impact_factors',
      reason: 'pre-clear',
      agentId: 'test-agent',
    });
    expect(id).to.be.a('number');

    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_datasource_snapshots WHERE id = ?`, [id]
    );
    expect(rows.length).to.equal(1);
    expect(rows[0].reason).to.equal('pre-clear');
    const parsed = JSON.parse(rows[0].data);
    expect(parsed.length).to.be.at.least(2); // 至少 Test Snap A/B
    expect(rows[0].row_count).to.equal(parsed.length);
  });

  it('writes per-row snapshot when rows passed', async function () {
    const { writeSnapshot } = await Zotero.Leadero.testAccess.getAuditUtils();
    const targetRows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_impact_factors WHERE journal_name = 'Test Snap A'`
    );
    const id = await writeSnapshot({
      tableName: 'leadero_impact_factors',
      reason: 'pre-update',
      agentId: 'test-agent',
      rows: targetRows,
    });
    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_datasource_snapshots WHERE id = ?`, [id]
    );
    expect(rows[0].row_count).to.equal(1);
    const parsed = JSON.parse(rows[0].data);
    expect(parsed[0].journal_name).to.equal('Test Snap A');
  });
});
