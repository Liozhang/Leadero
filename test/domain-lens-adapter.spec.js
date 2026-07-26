const TEST_PREFIX = 'TestLensAdapter';

describe('LensExternalSourceAdapter', function () {
  this.timeout(60000);
  let adapter, store;

  // Clear all lens tables before EACH it (child→parent FK order).
  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_contradictions`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_property_annotations`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_external_sources`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_lens_inquiries`);

    ({ default: adapter } = await import(
      '../src/core/brain/domainLens/LensExternalSourceAdapter.js'
    ));
    ({ default: store } = await import(
      '../src/core/brain/domainLens/DomainLensStore.js'
    ));
    await store.initialize();
  });

  afterEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_contradictions`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_property_annotations`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_external_sources`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_lens_inquiries`);
    // academic_knowledge is a separate brain table (not one of the 4 lens
    // tables) the adapter may write to; keep it scoped to this spec's prefix.
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_academic_knowledge WHERE description LIKE ?`,
      [`${TEST_PREFIX}%`],
    );
  });

  it('ingests external text without throwing', async function () {
    // Diagnostic: verify addExternalSource round-trip before adapter.ingest
    const sourceId = await store.addExternalSource({
      sourceKind: 'pasted_text',
      title: `${TEST_PREFIX} input`,
      rawText: 'Transformers use self-attention mechanism for sequence modeling.',
    });
    const directSource = await store.getExternalSource(sourceId);
    Zotero.debug(`[DIAG adapter] sourceId=${sourceId} directSource=${directSource ? 'found' : 'null'}`);
    window.assert(directSource, 'direct getExternalSource should find the source');

    const result = await adapter.ingest(sourceId);
    window.expect(result, 'adapter.ingest should return an object').to.be.an('object');
    window.expect(result).to.have.property('tokensUsed');
    window.expect(result).to.have.property('conceptsExtracted');
    const validOutcome =
      result.processed === true || result.reason === 'extractor_error';
    window
      .expect(
        validOutcome,
        `unexpected result: ${JSON.stringify(result)}`,
      )
      .to.equal(true);
  });

  it('returns processed=false for empty text', async function () {
    const sourceId = await store.addExternalSource({
      sourceKind: 'pasted_text',
      title: `${TEST_PREFIX} empty`,
      rawText: '',
    });
    const result = await adapter.ingest(sourceId);
    expect(result.processed).to.equal(false);
    expect(result.reason).to.equal('empty_text');
  });
});
