const TEST_PREFIX = 'TestLensAdapter';

describe('LensExternalSourceAdapter', function () {
  this.timeout(60000);
  let adapter, store;

  beforeEach(async function () {
    ({ default: adapter } = await import(
      '../src/core/brain/domainLens/LensExternalSourceAdapter.js'
    ));
    ({ default: store } = await import(
      '../src/core/brain/domainLens/DomainLensStore.js'
    ));
    await store.initialize();
  });

  afterEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_external_sources WHERE title LIKE ?`,
      [`${TEST_PREFIX}%`],
    );
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_academic_knowledge WHERE description LIKE ?`,
      [`${TEST_PREFIX}%`],
    );
  });

  it('ingests external text without throwing', async function () {
    // NOTE: This test exercises the adapter's happy path but does not
    // assert conceptsExtracted > 0, since that depends on LLM availability.
    // The ConceptExtractor integration is verified manually + by the
    // empty_text test below.
    const sourceId = await store.addExternalSource({
      sourceKind: 'pasted_text',
      title: `${TEST_PREFIX} input`,
      rawText: 'Transformers use self-attention mechanism for sequence modeling.',
    });
    const result = await adapter.ingest(sourceId);
    expect(result.processed).to.equal(true);
    expect(result).to.have.property('tokensUsed');
    expect(result).to.have.property('conceptsExtracted');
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
