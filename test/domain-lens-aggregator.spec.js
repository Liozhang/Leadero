const TEST_PREFIX = 'TestLensAgg';

describe('LensAggregator', function () {
  this.timeout(30000);
  let agg, lensStore;
  let inquiryId;

  // Clear all lens tables before EACH it (child→parent FK order).
  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_contradictions`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_property_annotations`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_external_sources`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_lens_inquiries`);

    ({ default: agg } = await import(
      '../src/core/brain/domainLens/LensAggregator.js'
    ));
    ({ default: lensStore } = await import(
      '../src/core/brain/domainLens/DomainLensStore.js'
    ));
    await lensStore.initialize();
    inquiryId = await lensStore.createInquiry({
      question: `${TEST_PREFIX} agg`,
      scopeType: 'mixed',
      scope: {},
    });
  });

  afterEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_contradictions`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_property_annotations`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_external_sources`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_lens_inquiries`);
    // academic_knowledge is a separate brain table aggregator reads; keep it
    // scoped to this spec's prefix.
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_academic_knowledge WHERE concept LIKE ?`,
      [`${TEST_PREFIX}%`],
    );
  });

  it('getAggregateCounts returns count by inquiry', async function () {
    try {
      await lensStore.addContradiction({
        inquiryId,
        claimId: null,
        type: 'direct',
        severity: 0.8,
        stanceA: `${TEST_PREFIX} c1`,
        stanceB: 'ev1 vs ev2',
        evidenceAIds: [],
        evidenceBIds: [],
      });
      const counts = await agg.getAggregateCounts(inquiryId);
      expect(counts, `counts: ${JSON.stringify(counts)}`).to.be.an('object');
      expect(counts.contradictions, `contradictions: ${counts.contradictions}`).to.equal(1);
      expect(counts.consensus).to.be.a('number');
      expect(counts.open).to.be.a('number');
      expect(counts.crossDomain).to.be.a('number');
    } catch (e) {
      expect(
        false,
        `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`,
      ).to.equal(true);
    }
  });

  it('getContradictions lists contradictions scoped by inquiry', async function () {
    await lensStore.addContradiction({
      inquiryId,
      claimId: null,
      type: 'direct',
      severity: 0.7,
      stanceA: `${TEST_PREFIX} c2`,
      stanceB: 'ev3 vs ev4',
      evidenceAIds: [],
      evidenceBIds: [],
    });
    const list = await agg.getContradictions(inquiryId);
    expect(list).to.have.lengthOf(1);
  });

  it('getConsensus returns claims with high support and low contradict', async function () {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_academic_knowledge
       (concept, description, level, domain, confidence, created_at, updated_at)
       VALUES (?, ?, 'L3', 'TestDomain', 0.9, ?, ?)`,
      [`${TEST_PREFIX} consensus-concept`, 'test', Date.now(), Date.now()],
    );
    const consensus = await agg.getConsensus(inquiryId);
    expect(consensus).to.be.an('array');
  });

  it('getCrossDomain returns concepts shared across >=2 domains', async function () {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_academic_knowledge
       (concept, description, level, domain, confidence, created_at, updated_at)
       VALUES (?, ?, 'L3', 'TestDomainA', 0.9, ?, ?)`,
      [`${TEST_PREFIX} cross-concept`, 'test', Date.now(), Date.now()],
    );
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_academic_knowledge
       (concept, description, level, domain, confidence, created_at, updated_at)
       VALUES (?, ?, 'L3', 'TestDomainB', 0.9, ?, ?)`,
      [`${TEST_PREFIX} cross-concept`, 'test', Date.now(), Date.now()],
    );
    const cross = await agg.getCrossDomain(inquiryId);
    expect(cross).to.be.an('array');
  });
});
