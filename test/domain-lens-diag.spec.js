describe('DomainLensStore root-cause', function () {
  this.timeout(30000);

  it('createInquiry diagnostic', async function () {
    const diagFile = 'D:\\github_code\\leadero\\.scaffold\\test\\profile\\lens-diag.txt';
    async function log(msg) {
      const ts = new Date().toISOString();
      const line = `[${ts}] ${msg}\n`;
      Zotero.debug(line);
      try {
        await IOUtils.writeUTF8(diagFile, line, { append: true });
      } catch (e) {
        Zotero.debug(`[DIAG] write failed: ${e}`);
      }
    }

    try {
      await log('starting test');

      await Zotero.DB.queryAsync(`DELETE FROM leadero_lens_inquiries`);
      await log('cleared table');

      const store = (await import('../src/core/brain/domainLens/DomainLensStore.js')).default;
      await log('imported store');
      await store.initialize();
      await log('initialized store');

      const id = await store.createInquiry({
        question: 'diag test',
        scopeType: 'mixed',
        scope: {},
      });
      await log(`createInquiry returned id=${id} type=${typeof id}`);

      if (typeof id !== 'number' || id <= 0) {
        throw new Error(`Expected positive number, got ${id} (${typeof id})`);
      }

      const inquiry = await store.getInquiry(id);
      await log(`getInquiry returned=${JSON.stringify(inquiry)}`);

      if (!inquiry) {
        throw new Error(`getInquiry(${id}) returned null`);
      }

      await log('test PASSED');
    } catch (e) {
      await log(`test FAILED: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`);
      throw e;
    }
  });
});
