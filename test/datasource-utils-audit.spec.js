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
