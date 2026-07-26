describe('DB primitive diagnostic v2', function () {
  it('raw queryAsync INSERT returns nothing', async function () {
    try {
      await Zotero.DB.queryAsync(`CREATE TABLE IF NOT EXISTS diag_raw2 (id INTEGER PRIMARY KEY AUTOINCREMENT, val TEXT)`);
      const insertResult = await Zotero.DB.queryAsync(`INSERT INTO diag_raw2 (val) VALUES (?)`, ['raw']);
      Zotero.debug(`[DIAGv2] insertResult type=${typeof insertResult}`);
      const rows = await Zotero.DB.queryAsync(`SELECT last_insert_rowid() AS lid`);
      Zotero.debug(`[DIAGv2] last_insert_rowid rows count=${rows?.length}`);
      const all = await Zotero.DB.queryAsync(`SELECT * FROM diag_raw2`);
      Zotero.debug(`[DIAGv2] all count=${all?.length}`);
      await Zotero.DB.queryAsync(`DROP TABLE diag_raw2`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      Zotero.debug(`[DIAGv2] raw queryAsync error: ${msg}`);
      throw new Error(`raw queryAsync failed: ${msg}`);
    }
  });

  it('executeTransaction roundtrip', async function () {
    try {
      await Zotero.DB.queryAsync(`CREATE TABLE IF NOT EXISTS diag_txn3 (id INTEGER PRIMARY KEY AUTOINCREMENT, val TEXT)`);
      let insertedId = null;
      await Zotero.DB.executeTransaction(async () => {
        await Zotero.DB.queryAsync(`INSERT INTO diag_txn3 (val) VALUES (?)`, ['txn']);
        const rows = await Zotero.DB.queryAsync(`SELECT last_insert_rowid() AS lid`);
        insertedId = rows?.[0]?.lid;
        Zotero.debug(`[DIAGv2] txn insertedId=${insertedId} type=${typeof insertedId}`);
      });
      Zotero.debug(`[DIAGv2] txn completed, insertedId=${insertedId}`);
      const all = await Zotero.DB.queryAsync(`SELECT * FROM diag_txn3`);
      Zotero.debug(`[DIAGv2] txn all count=${all?.length}`);
      await Zotero.DB.queryAsync(`DROP TABLE diag_txn3`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      Zotero.debug(`[DIAGv2] executeTransaction error: ${msg}`);
      throw new Error(`executeTransaction failed: ${msg}`);
    }
  });
});
