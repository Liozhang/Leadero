const TEST_PREFIX = 'TestLensSync';

describe('ContradictionSync', function () {
  this.timeout(30000);
  let sync, lensStore;

  // Clear all lens tables before EACH it (child→parent FK order).
  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_contradictions`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_property_annotations`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_external_sources`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_lens_inquiries`);

    ({ default: sync } = await import(
      '../src/core/brain/domainLens/ContradictionSync.js'
    ));
    ({ default: lensStore } = await import(
      '../src/core/brain/domainLens/DomainLensStore.js'
    ));
    await lensStore.initialize();
  });

  afterEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_contradictions`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_brain_property_annotations`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_external_sources`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_lens_inquiries`);
  });

  it('syncs direct contradictions from EvidenceChain records', async function () {
    const fakeContradictions = [
      {
        evidenceIdA: 'ev:1',
        evidenceIdB: 'ev:2',
        type: 'direct',
        description: 'claim X is both supported and contradicted',
        detectedAt: Date.now(),
      },
    ];
    const result = await sync.syncFromRecords(fakeContradictions, {
      inquiryId: null,
      stanceASuffix: TEST_PREFIX,
    });
    expect(result.synced).to.equal(1);

    const list = await lensStore.listContradictions({ type: 'direct' });
    const ours = list.filter((c) => c.stanceA?.startsWith(TEST_PREFIX));
    expect(ours).to.have.lengthOf(1);
    expect(ours[0].type).to.equal('direct');
  });

  it('maps medium_conflict to medium type', async function () {
    const fakeContradictions = [
      {
        evidenceIdA: 'ev:3',
        evidenceIdB: 'ev:4',
        type: 'medium_conflict',
        description: 'weak conflict',
        detectedAt: Date.now(),
      },
    ];
    await sync.syncFromRecords(fakeContradictions, {
      inquiryId: null,
      stanceASuffix: TEST_PREFIX,
    });
    const list = await lensStore.listContradictions({ type: 'medium' });
    const ours = list.filter((c) => c.stanceA?.startsWith(TEST_PREFIX));
    expect(ours).to.have.lengthOf(1);
  });

  it('skips duplicates (same evidence pair already synced)', async function () {
    const fakeContradictions = [
      {
        evidenceIdA: 'ev:5',
        evidenceIdB: 'ev:6',
        type: 'direct',
        description: 'dup test',
        detectedAt: Date.now(),
      },
    ];
    await sync.syncFromRecords(fakeContradictions, {
      inquiryId: null,
      stanceASuffix: TEST_PREFIX,
    });
    const secondResult = await sync.syncFromRecords(fakeContradictions, {
      inquiryId: null,
      stanceASuffix: TEST_PREFIX,
    });
    expect(secondResult.synced).to.equal(0);
    expect(secondResult.duplicates).to.equal(1);
  });
});
