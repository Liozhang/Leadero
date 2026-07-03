const TEST_PREFIX = 'TestLens';

describe('DomainLensStore: inquiries + external_sources', function () {
  this.timeout(30000);
  let store;

  beforeEach(async function () {
    ({ default: store } = await import(
      '../src/core/brain/domainLens/DomainLensStore.js'
    ));
    await store.initialize();
  });

  afterEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_lens_inquiries WHERE question LIKE ?`,
      [`${TEST_PREFIX}%`],
    );
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_external_sources WHERE title LIKE ?`,
      [`${TEST_PREFIX}%`],
    );
  });

  it('creates an inquiry and reads it back', async function () {
    const id = await store.createInquiry({
      question: `${TEST_PREFIX} transformer vs SSM`,
      scopeType: 'collection',
      scope: { collectionIds: [1, 2] },
    });
    expect(id).to.be.a('number');
    expect(id).to.be.greaterThan(0);

    const inquiry = await store.getInquiry(id);
    expect(inquiry.question).to.include('transformer');
    expect(inquiry.scopeType).to.equal('collection');
    expect(inquiry.status).to.equal('pending');
    expect(inquiry.scope.collectionIds).to.deep.equal([1, 2]);
  });

  it('updates inquiry status', async function () {
    const id = await store.createInquiry({
      question: `${TEST_PREFIX} status test`,
      scopeType: 'single_item',
      scope: { itemIds: [10] },
    });
    await store.updateInquiryStatus(id, 'done');
    const inquiry = await store.getInquiry(id);
    expect(inquiry.status).to.equal('done');
    expect(inquiry.lastRunAt).to.be.a('number');
  });

  it('lists inquiries ordered by createdAt desc', async function () {
    const id1 = await store.createInquiry({
      question: `${TEST_PREFIX} list A`,
      scopeType: 'mixed',
      scope: {},
    });
    await new Promise((r) => setTimeout(r, 10));
    const id2 = await store.createInquiry({
      question: `${TEST_PREFIX} list B`,
      scopeType: 'mixed',
      scope: {},
    });
    const list = await store.listInquiries();
    const filtered = list.filter((i) => i.question.startsWith(TEST_PREFIX));
    expect(filtered[0].id).to.equal(id2);
    expect(filtered[1].id).to.equal(id1);
  });

  // NOTE: cascade behavior is verified in Task 4 once addAnnotation
  // performs a real INSERT. Until then, this only verifies deleteInquiry
  // succeeds and listAnnotationsByInquiry returns [] (which the placeholder
  // always does).
  it('deletes an inquiry', async function () {
    const id = await store.createInquiry({
      question: `${TEST_PREFIX} delete`,
      scopeType: 'mixed',
      scope: {},
    });
    await store.addAnnotation({
      inquiryId: id,
      targetType: 'concept',
      targetId: 1,
      importance: 0.8,
      importanceReason: 'test',
    });
    await store.deleteInquiry(id);
    const inquiry = await store.getInquiry(id);
    expect(inquiry).to.be.null;
    const annos = await store.listAnnotationsByInquiry(id);
    expect(annos).to.have.lengthOf(0);
  });

  it('adds and fetches an external source', async function () {
    const id = await store.addExternalSource({
      sourceKind: 'pasted_text',
      title: `${TEST_PREFIX} note`,
      rawText: 'Some pasted content about transformers.',
    });
    const src = await store.getExternalSource(id);
    expect(src.sourceKind).to.equal('pasted_text');
    expect(src.rawText).to.include('transformers');
  });

  it('lists external sources by kind', async function () {
    await store.addExternalSource({
      sourceKind: 'pasted_text',
      title: `${TEST_PREFIX} p1`,
      rawText: 'a',
    });
    await store.addExternalSource({
      sourceKind: 'imported_file',
      ref: 'note.md',
      title: `${TEST_PREFIX} f1`,
      rawText: 'b',
    });
    const pasted = await store.listExternalSources({ sourceKind: 'pasted_text' });
    const filtered = pasted.filter((s) => s.title.startsWith(TEST_PREFIX));
    expect(filtered).to.have.lengthOf(1);
    expect(filtered[0].sourceKind).to.equal('pasted_text');
  });
});
