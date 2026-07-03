describe('Domain Lens Schema', function () {
  this.timeout(30000);

  it('initializes 4 lens tables', async function () {
    const { default: lensSchema } = await import(
      '../src/core/brain/domainLens/schema.js'
    );
    await lensSchema.initialize();

    const tables = await Zotero.DB.queryAsync(
      `SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'leadero_lens_%' OR name = 'leadero_brain_contradictions' OR name = 'leadero_external_sources' OR name = 'leadero_brain_property_annotations'`
    );
    const names = tables.map((r) => r.name);
    expect(names).to.include('leadero_lens_inquiries');
    expect(names).to.include('leadero_brain_property_annotations');
    expect(names).to.include('leadero_external_sources');
    expect(names).to.include('leadero_brain_contradictions');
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
