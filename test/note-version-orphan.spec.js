/**
 * NoteVersionStore.deleteOrphans 测试
 *
 * 验证:删除指向不存在 note 的孤儿版本记录。
 * 这是修复 basic.ts 中 getNotes() 时序竞争的兜底机制。
 */
const expect = window.expect;
const assert = window.assert;

describe('NoteVersionStore.deleteOrphans', function () {
  this.timeout(30000);

  const { noteVersionStore } = Zotero.Leadero.cleanup;

  before(async function () {
    // Ensure table exists (initialize is lazy; first deleteOrphans call creates it)
    await noteVersionStore.deleteOrphans();
  });

  async function insertVersion(noteId, content = 'snapshot') {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_note_versions (note_id, content, source, tool_name, session_id, created_at)
       VALUES (?, ?, 'ai', 'test', NULL, ?)`,
      [noteId, content, Date.now()],
    );
  }

  async function countOrphans() {
    const rows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS cnt FROM leadero_note_versions
       WHERE note_id NOT IN (SELECT itemID FROM itemNotes)`,
    );
    return rows[0]?.cnt ?? 0;
  }

  it('removes versions pointing to non-existent notes', async function () {
    // Create a real note
    const parent = new Zotero.Item('journalArticle');
    parent.setField('title', 'Test Parent');
    await parent.saveTx();
    const note = new Zotero.Item('note');
    note.parentID = parent.id;
    note.setNote('test content');
    await note.saveTx();

    // Insert: 1 valid version + 2 orphan versions
    await insertVersion(note.id, 'valid');
    await insertVersion(999999, 'orphan1');
    await insertVersion(999998, 'orphan2');

    const beforeOrphans = await countOrphans();
    expect(beforeOrphans, 'should have 2 orphans before sweep').to.equal(2);

    // Call deleteOrphans
    const removed = await noteVersionStore.deleteOrphans();

    expect(removed, 'should report 2 removed').to.equal(2);
    expect(await countOrphans(), 'should have 0 orphans after sweep').to.equal(0);

    // Real note's version should still exist
    const validRows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS cnt FROM leadero_note_versions WHERE note_id = ?`,
      [note.id],
    );
    expect(validRows[0].cnt, 'valid version preserved').to.equal(1);

    // Cleanup
    await parent.eraseTx();
  });

  it('returns 0 when no orphans exist', async function () {
    // Ensure clean state for this assertion (sweep prior orphans first)
    await noteVersionStore.deleteOrphans();
    const removed = await noteVersionStore.deleteOrphans();
    expect(removed, 'no further orphans').to.equal(0);
  });
});
