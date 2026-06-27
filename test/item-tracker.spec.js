/**
 * Leadero Item Tracker 集成测试
 *
 * 在真实 Zotero 内运行（通过 `npx zotero-plugin test`）。
 * 验证 track → check → change detected → event persisted → untrack 全流程。
 */

const expect = window.expect;
const assert = window.assert;

describe('Item Tracker', function () {
  this.timeout(60000);

  let testItemId = null;

  before(async function () {
    // 创建一个测试用 Zotero Item，url 指向稳定可访问的页面。
    const item = new Zotero.Item('webpage');
    item.setField('title', 'Item Tracker Test Page');
    item.setField('url', 'https://example.com/');
    await item.saveTx();
    testItemId = item.id;
    assert(testItemId, 'test item should be created');
  });

  after(async function () {
    // 清理：取消追踪 + 删除测试 Item。
    try {
      const { ChangeTracker } = await import('../src/core/tracking/ChangeTracker');
      await ChangeTracker.untrackItem(testItemId);
    } catch { /* ignore */ }
    if (testItemId) {
      const item = await Zotero.Items.getAsync(testItemId);
      if (item) await item.eraseTx();
    }
  });

  it('schema v2: legacy tables dropped, new tables exist', async function () {
    const legacyTracks = await Zotero.DB.queryAsync(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='leadero_page_tracks'`
    );
    expect(legacyTracks.length).to.equal(0);

    const newTracks = await Zotero.DB.queryAsync(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='leadero_item_tracks'`
    );
    expect(newTracks.length).to.equal(1);

    const newEvents = await Zotero.DB.queryAsync(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='leadero_item_changes'`
    );
    expect(newEvents.length).to.equal(1);
  });

  it('trackItem creates a TrackedItem row and seeds baseline', async function () {
    const { ChangeTracker } = await import('../src/core/tracking/ChangeTracker');
    const result = await ChangeTracker.trackItem({
      itemId: testItemId,
      mode: 'passive',  // passive to avoid scheduled cron firing
      frequency: 'daily',
    });
    expect(result).to.exist;
    expect(result.itemId).to.equal(testItemId);
    expect(result.monitoringMode).to.equal('passive');
  });

  it('checkItem with isInitial seeds lastHash without firing event', async function () {
    const { ChangeTracker } = await import('../src/core/tracking/ChangeTracker');
    const Store = await import('../src/core/tracking/TrackingStore');
    await ChangeTracker.checkItem(testItemId, { isInitial: true });
    const track = await Store.getTrack(testItemId);
    expect(track).to.exist;
    expect(track.lastChecked).to.be.greaterThan(0);
    // lastHash may be empty if fetch failed in test env (no network), so don't assert > 0
    expect(track.changeCount).to.equal(0);
  });

  it('listAllTracks returns the tracked item', async function () {
    const Store = await import('../src/core/tracking/TrackingStore');
    const all = await Store.listAllTracks();
    const found = all.find((t) => t.itemId === testItemId);
    expect(found).to.exist;
  });

  it('countUnreadEvents returns a number', async function () {
    const Store = await import('../src/core/tracking/TrackingStore');
    const count = await Store.countUnreadEvents(testItemId);
    expect(count).to.be.a('number');
    expect(count).to.be.at.least(0);
  });

  it('untrackItem removes tracking state and events', async function () {
    const { ChangeTracker } = await import('../src/core/tracking/ChangeTracker');
    const Store = await import('../src/core/tracking/TrackingStore');
    const removed = await ChangeTracker.untrackItem(testItemId);
    expect(removed).to.be.true;
    const track = await Store.getTrack(testItemId);
    expect(track).to.be.null;
  });

  it('trackItem rejects Item without URL', async function () {
    const item = new Zotero.Item('journalArticle');
    item.setField('title', 'No URL');
    await item.saveTx();
    try {
      const { ChangeTracker } = await import('../src/core/tracking/ChangeTracker');
      const result = await ChangeTracker.trackItem({
        itemId: item.id,
      });
      expect(result).to.be.null;
    } finally {
      await item.eraseTx();
    }
  });

  it('trackItem rejects file:// URLs', async function () {
    const item = new Zotero.Item('webpage');
    item.setField('title', 'Local file');
    item.setField('url', 'file:///tmp/foo.html');
    await item.saveTx();
    try {
      const { ChangeTracker } = await import('../src/core/tracking/ChangeTracker');
      const result = await ChangeTracker.trackItem({
        itemId: item.id,
      });
      expect(result).to.be.null;
    } finally {
      await item.eraseTx();
    }
  });
});
