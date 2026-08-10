describe('DomainLensStore minimal smoke', function () {
  this.timeout(30000);
  let store;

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

  it('createInquiry returns a positive id', async function () {
    const id = await store.createInquiry({
      question: 'smoke test',
      scopeType: 'mixed',
      scope: {},
    });
    const diag = `createInquiry returned id=${id} type=${typeof id}\n`;
    try {
      await IOUtils.writeUTF8(
        'D:\\github_code\\leadero\\.scaffold\\test\\profile\\lens-diag.txt',
        diag,
      );
    } catch (e) {
      Zotero.debug(`[DIAG] write failed: ${e}`);
    }
    if (typeof id !== 'number' || id <= 0) {
      throw new Error(`Expected positive number, got ${id} (${typeof id})`);
    }
    const inquiry = await store.getInquiry(id);
    if (!inquiry) {
      throw new Error(`getInquiry(${id}) returned null`);
    }
    if (inquiry.question !== 'smoke test') {
      throw new Error(`Expected "smoke test", got "${inquiry.question}"`);
    }
  });
});
