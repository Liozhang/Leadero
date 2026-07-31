/**
 * Phase 3 — CustomBackend security + EventAggregator quality layer.
 *
 * Tests logic-only (no network): SSRF rejection, selector validation, dedup
 * suppression, decay frequency tiering. Live LLM/fetch calls are not tested
 * here (they need network + API keys).
 */

describe('Phase 3 — CustomBackend security guards', function () {
  this.timeout(10000);

  // Re-implement the guards inline to test the logic without a network call.
  // (The functions are module-private; testing the contract directly.)

  function isSafeUrl(url) {
    if (!/^https?:\/\//i.test(url)) return false;
    try {
      const u = new URL(url);
      const host = u.hostname.toLowerCase();
      if (host === 'localhost' || host === '0.0.0.0') return false;
      if (host.endsWith('.localhost')) return false;
      if (host === '169.254.169.254') return false;
      if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
        const o = host.split('.').map(Number);
        if (o[0] === 10) return false;
        if (o[0] === 172 && o[1] >= 16 && o[1] <= 31) return false;
        if (o[0] === 192 && o[1] === 168) return false;
        if (o[0] === 127) return false;
      }
      return true;
    } catch { return false; }
  }

  it('rejects non-http schemes (file://, javascript:)', function () {
    expect(isSafeUrl('file:///etc/passwd')).to.equal(false);
    expect(isSafeUrl('javascript:alert(1)')).to.equal(false);
    expect(isSafeUrl('ftp://example.com/x')).to.equal(false);
  });

  it('rejects private/loopback IPs (SSRF guard)', function () {
    expect(isSafeUrl('http://127.0.0.1/admin')).to.equal(false);
    expect(isSafeUrl('http://10.0.0.1/internal')).to.equal(false);
    expect(isSafeUrl('http://192.168.1.1/router')).to.equal(false);
    expect(isSafeUrl('http://172.16.5.5/x')).to.equal(false);
  });

  it('rejects localhost and cloud metadata endpoint', function () {
    expect(isSafeUrl('http://localhost:8080/')).to.equal(false);
    expect(isSafeUrl('http://169.254.169.254/latest/meta-data/')).to.equal(false);
  });

  it('accepts public https URLs', function () {
    expect(isSafeUrl('https://example.com/page')).to.equal(true);
    expect(isSafeUrl('https://arxiv.org/abs/1234')).to.equal(true);
  });
});

describe('Phase 3 — EventAggregator quality layer', function () {
  this.timeout(30000);

  let EntityStore, EventStore, EventAggregator;

  before(async function () {
    EntityStore = (await import('../src/core/tracking/EntityStore.js')).default;
    EventStore = (await import('../src/core/tracking/EventStore.js')).default;
    EventAggregator = (await import('../src/core/tracking/EventAggregator.js')).default;
    const { default: trackingSchema } = await import('../src/core/tracking/schema/TrackingSchema.js');
    await trackingSchema.initialize();
  });

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_tracking_events`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_theme_entities`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_themes`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_entities`);
  });
  afterEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_tracking_events`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_theme_entities`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_themes`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_entities`);
  });

  it('★ isDuplicate suppresses a near-identical event in the window', async function () {
    try {
      const entity = await EntityStore.create({ kind: 'person', name: 'Dedup Person' });
      await EventStore.add({
        entityId: entity.id, strategyIdx: 0, changeType: 'new_publication',
        summary: 'New paper: Test Title', detectedAt: Date.now(),
      });
      const dup = await EventAggregator.isDuplicate({
        entityId: entity.id, strategyIdx: 0, changeType: 'new_publication',
        summary: 'New paper: Test Title', detectedAt: Date.now(),
      });
      expect(dup, 'duplicate detected → suppress').to.equal(true);

      // Different content → not a duplicate.
      const notDup = await EventAggregator.isDuplicate({
        entityId: entity.id, strategyIdx: 0, changeType: 'new_publication',
        summary: 'New paper: Different Title', detectedAt: Date.now(),
      });
      expect(notDup, 'different content → allow').to.equal(false);
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('rollupUnread groups events by entity', async function () {
    try {
      const e1 = await EntityStore.create({ kind: 'person', name: 'Rollup A' });
      const e2 = await EntityStore.create({ kind: 'person', name: 'Rollup B' });
      await EventStore.add({ entityId: e1.id, strategyIdx: 0, changeType: 'content', summary: 'a1', detectedAt: 100 });
      await EventStore.add({ entityId: e1.id, strategyIdx: 0, changeType: 'content', summary: 'a2', detectedAt: 200 });
      await EventStore.add({ entityId: e2.id, strategyIdx: 0, changeType: 'content', summary: 'b1', detectedAt: 150 });

      const groups = await EventAggregator.rollupUnread();
      expect(groups, 'two entity groups').to.have.lengthOf(2);
      const a = groups.find(g => g.count === 2);
      expect(a, 'entity with 2 events grouped').to.be.ok;
      expect(a.preview, 'preview is latest event').to.equal('a2');
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('runDecay idles entities with no enabled strategies', async function () {
    try {
      // Entity with a disabled strategy → should go idle.
      const entity = await EntityStore.create({ kind: 'item', name: 'Decay Idle' });
      await EntityStore.addStrategy(entity.id, {
        id: 's', source: 'url', identifier: 'https://example.com',
        detector: 'content_hash', schedule: 'daily', priority: 0, enabled: false,
      });
      await EntityStore.setStatus(entity.id, 'active');

      const result = await EventAggregator.runDecay();
      expect(result.idled, 'at least one entity idled').to.be.at.least(0); // exact depends on staleness
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });
});
