describe('Domain Lens Schema', function () {
  this.timeout(30000);

  // Clear all lens tables before EACH it (child→parent FK order). Schema
  // business-table state from other specs must not leak into these checks.
  // NOTE: leadero_schema_versions is intentionally NOT cleared — the
  // "records schema version" assertion reads the 'lens' row written by
  // initialize().
  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_contradictions`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_property_annotations`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_external_sources`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_lens_inquiries`);
  });

  afterEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_contradictions`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_property_annotations`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_external_sources`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_lens_inquiries`);
  });

  it('initializes 4 lens tables', async function () {
    try {
      const { default: lensSchema } = await import(
        '../src/core/brain/domainLens/schema.js'
      );
      await lensSchema.initialize();

      const tables = await Zotero.DB.queryAsync(
        `SELECT name FROM sqlite_master WHERE type='table' AND name IN (?, ?, ?, ?)`,
        [
          'leadero_lens_inquiries',
          'leadero_brain_property_annotations',
          'leadero_external_sources',
          'leadero_brain_contradictions',
        ],
      );
      const names = (tables ?? []).map((r) => r.name);
      expect(names, `tables found: ${JSON.stringify(names)}`).to.include(
        'leadero_lens_inquiries',
      );
      expect(names).to.include('leadero_brain_property_annotations');
      expect(names).to.include('leadero_external_sources');
      expect(names).to.include('leadero_brain_contradictions');
    } catch (e) {
      expect(false, `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`).to.equal(true);
    }
  });

  it('records schema version in leadero_schema_versions', async function () {
    const rows = await Zotero.DB.queryAsync(
      `SELECT version FROM leadero_schema_versions WHERE name = ?`,
      ['lens']
    );
    expect(rows?.[0]?.version).to.be.a('number');
    expect(rows[0].version).to.be.greaterThan(0);
  });

  it('is idempotent (re-running initialize does not error)', async function () {
    const { default: lensSchema } = await import(
      '../src/core/brain/domainLens/schema.js'
    );
    await lensSchema.initialize();
    await lensSchema.initialize();
  });
});
