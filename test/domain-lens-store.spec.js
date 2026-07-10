const TEST_PREFIX = 'TestLens';

describe('DomainLensStore: inquiries + external_sources', function () {
  this.timeout(30000);
  let store;

  // Clear all lens tables before EACH it (child→parent FK order).
  // The shared Zotero profile SQLite persists across runs and across specs;
  // before-only (runs once per describe) and prefix-LIKE afterEach leave
  // cross-spec / cross-describe pollution that breaks counts.
  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_contradictions`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_property_annotations`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_external_sources`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_lens_inquiries`);

    ({ default: store } = await import(
      '../src/core/brain/domainLens/DomainLensStore.js'
    ));
    await store.initialize();
  });

  // Double safety: also full-clear after each it (belt and suspenders).
  afterEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_contradictions`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_property_annotations`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_external_sources`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_lens_inquiries`);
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

describe('DomainLensStore: contradictions + annotations', function () {
  this.timeout(30000);
  let store;
  let inquiryId;

  // Clear all lens tables before EACH it (child→parent FK order).
  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_contradictions`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_property_annotations`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_external_sources`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_lens_inquiries`);


    ({ default: store } = await import(
      '../src/core/brain/domainLens/DomainLensStore.js'
    ));
    await store.initialize();
    inquiryId = await store.createInquiry({
      question: `${TEST_PREFIX} contradiction test`,
      scopeType: 'mixed',
      scope: {},
    });
  });

  afterEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_contradictions`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_property_annotations`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_external_sources`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_lens_inquiries`);
  });

  it('adds a contradiction and lists it', async function () {
    await store.addContradiction({
      inquiryId,
      claimId: 42,
      type: 'direct',
      severity: 0.8,
      stanceA: `${TEST_PREFIX} SSM is better`,
      stanceB: `${TEST_PREFIX} Transformer still wins`,
      evidenceAIds: [1, 2],
      evidenceBIds: [3],
    });
    const list = await store.listContradictions({ inquiryId });
    expect(list).to.have.lengthOf(1);
    expect(list[0].type).to.equal('direct');
    expect(list[0].severity).to.be.closeTo(0.8, 0.001);
    expect(list[0].evidenceAIds).to.deep.equal([1, 2]);
  });

  it('filters contradictions by status', async function () {
    await store.addContradiction({
      inquiryId,
      claimId: 1,
      type: 'medium',
      severity: 0.5,
      stanceA: `${TEST_PREFIX} a1`,
      stanceB: `${TEST_PREFIX} b1`,
      evidenceAIds: [],
      evidenceBIds: [],
    });
    const active = await store.listContradictions({
      inquiryId,
      status: 'active',
    });
    const resolved = await store.listContradictions({
      inquiryId,
      status: 'resolved',
    });
    expect(active).to.have.lengthOf(1);
    expect(resolved).to.have.lengthOf(0);
  });

  it('resolves a contradiction', async function () {
    const cId = await store.addContradiction({
      inquiryId,
      claimId: 1,
      type: 'direct',
      severity: 0.7,
      stanceA: `${TEST_PREFIX} a2`,
      stanceB: `${TEST_PREFIX} b2`,
      evidenceAIds: [],
      evidenceBIds: [],
    });
    await store.resolveContradiction(cId, 'New evidence unified both views');
    const list = await store.listContradictions({ inquiryId });
    const target = list.find((c) => c.id === cId);
    expect(target.status).to.equal('resolved');
    expect(target.resolution).to.include('unified');
    expect(target.resolvedAt).to.be.a('number');
  });

  it('adds and lists annotations by inquiry', async function () {
    await store.addAnnotation({
      inquiryId,
      targetType: 'concept',
      targetId: 1,
      importance: 0.9,
      importanceReason: 'high-impact problem',
      necessity: 0.7,
      necessityReason: 'real-world demand',
      novelty: 0.3,
      noveltyReason: 'well-explored',
      consensusState: 'controversial',
      consensusReason: 'mixed evidence',
    });
    const list = await store.listAnnotationsByInquiry(inquiryId);
    expect(list).to.have.lengthOf(1);
    expect(list[0].importance).to.be.closeTo(0.9, 0.001);
    expect(list[0].consensusState).to.equal('controversial');
  });

  it('annotation UNIQUE(inquiry_id, target_type, target_id) replaces on second add', async function () {
    await store.addAnnotation({
      inquiryId,
      targetType: 'concept',
      targetId: 1,
      importance: 0.9,
    });
    await store.addAnnotation({
      inquiryId,
      targetType: 'concept',
      targetId: 1,
      importance: 0.5,
    });
    const list = await store.listAnnotationsByInquiry(inquiryId);
    expect(list).to.have.lengthOf(1);
    expect(list[0].importance).to.be.closeTo(0.5, 0.001);
  });
});
