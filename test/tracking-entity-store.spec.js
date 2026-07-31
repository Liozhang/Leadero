/**
 * EntityStore — unified tracked-entity CRUD over leadero_entities.
 *
 * Verifies create/get/upsert, multi-source strategy JSON round-trip + dedup,
 * list queries, and delete. Strategies/aliases/metadata are JSON columns and
 * must survive parse → stringify round-trips.
 *
 * Depends on TrackingSchema having run (its spec initializes the tables);
 * this spec also calls initialize() defensively. Business tables are cleared
 * beforeEach/afterEach; leadero_schema_versions is preserved.
 */

describe('Unified Tracking — EntityStore', function () {
  this.timeout(30000);

  let EntityStore;
  let ThemeStore; // not yet implemented; inline SQL for theme linkage tests

  before(async function () {
    const mod = await import('../src/core/tracking/EntityStore.js');
    EntityStore = mod.default;
    // Ensure tables exist (TrackingSchema spec may run in any order).
    const { default: trackingSchema } = await import(
      '../src/core/tracking/schema/TrackingSchema.js'
    );
    await trackingSchema.initialize();
    await EntityStore.initialize();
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

  it('create + get round-trips scalar fields', async function () {
    try {
      const created = await EntityStore.create({
        kind: 'person',
        name: 'Ada Lovelace',
        description: 'First programmer',
        source: 'manual',
      });
      expect(created.id, 'create must return an id').to.be.ok;

      const fetched = await EntityStore.get(created.id);
      expect(fetched, 'get must return the entity').to.be.ok;
      expect(fetched.kind).to.equal('person');
      expect(fetched.name).to.equal('Ada Lovelace');
      expect(fetched.description).to.equal('First programmer');
      expect(fetched.source).to.equal('manual');
      expect(fetched.status).to.equal('idle');
      expect(fetched.strategies, 'new entity has no strategies').to.deep.equal([]);
    } catch (e) {
      expect(
        false,
        `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`,
      ).to.equal(true);
    }
  });

  it('create round-trips JSON fields: aliases, metadata, strategies', async function () {
    try {
      const created = await EntityStore.create({
        kind: 'item',
        name: 'Some Webpage',
        aliases: ['alias1', 'alias2'],
        metadata: { zoteroItemId: 12345, extra: { nested: true } },
        strategies: [
          {
            id: 'strat-1',
            source: 'url',
            identifier: 'https://example.com',
            detector: 'content_hash',
            schedule: 'daily',
            priority: 0,
            enabled: true,
          },
        ],
      });

      const fetched = await EntityStore.get(created.id);
      expect(fetched.aliases, 'aliases round-trip').to.deep.equal(['alias1', 'alias2']);
      expect(fetched.metadata.zoteroItemId, 'metadata.zoteroItemId round-trip').to.equal(12345);
      expect(fetched.metadata.extra.nested, 'nested metadata survives').to.equal(true);
      expect(fetched.strategies, 'strategies round-trip').to.have.lengthOf(1);
      expect(fetched.strategies[0].source).to.equal('url');
      expect(fetched.strategies[0].identifier).to.equal('https://example.com');
    } catch (e) {
      expect(
        false,
        `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`,
      ).to.equal(true);
    }
  });

  it('upsert returns existing entity without duplicating', async function () {
    try {
      const first = await EntityStore.upsert({ kind: 'person', name: 'Dup Person' });
      const second = await EntityStore.upsert({ kind: 'person', name: 'Dup Person' });
      expect(second.id, 'upsert should return same id').to.equal(first.id);

      const count = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS cnt FROM leadero_entities WHERE kind = 'person' AND name = 'Dup Person'`,
      );
      expect((((count ?? [])[0]) || {}).cnt, 'no duplicate rows').to.equal(1);
    } catch (e) {
      expect(
        false,
        `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`,
      ).to.equal(true);
    }
  });

  it('addStrategy dedups by (source, identifier) keeping the new one', async function () {
    try {
      const entity = await EntityStore.create({ kind: 'person', name: 'Strat Dedup' });
      await EntityStore.addStrategy(entity.id, {
        id: 'old', source: 'orcid', identifier: '0000-0001-2345-6789',
        detector: 'incremental', schedule: 'daily', priority: 5, enabled: true,
      });
      // Same source+identifier, different id/priority → replaces, not appends.
      const updated = await EntityStore.addStrategy(entity.id, {
        id: 'new', source: 'orcid', identifier: '0000-0001-2345-6789',
        detector: 'incremental', schedule: 'daily', priority: 1, enabled: true,
      });
      expect(updated.strategies, 'dedup keeps 1, not 2').to.have.lengthOf(1);
      expect(updated.strategies[0].id).to.equal('new');

      // Different source appends.
      const withTwo = await EntityStore.addStrategy(entity.id, {
        id: 'oa', source: 'openalex_author', identifier: 'A9214',
        detector: 'incremental', schedule: 'daily', priority: 2, enabled: true,
      });
      expect(withTwo.strategies, 'different source appends').to.have.lengthOf(2);
      // Sorted by priority (new=1 before oa=2).
      expect(withTwo.strategies[0].id).to.equal('new');
      expect(withTwo.strategies[1].id).to.equal('oa');
    } catch (e) {
      expect(
        false,
        `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`,
      ).to.equal(true);
    }
  });

  it('removeStrategy removes by id only', async function () {
    try {
      const entity = await EntityStore.create({ kind: 'person', name: 'Strat Remove' });
      await EntityStore.addStrategy(entity.id, {
        id: 'keep', source: 'orcid', identifier: 'X',
        detector: 'incremental', schedule: 'daily', priority: 0, enabled: true,
      });
      await EntityStore.addStrategy(entity.id, {
        id: 'drop', source: 'openalex_author', identifier: 'Y',
        detector: 'incremental', schedule: 'daily', priority: 1, enabled: true,
      });
      const after = await EntityStore.removeStrategy(entity.id, 'drop');
      expect(after.strategies, 'one removed').to.have.lengthOf(1);
      expect(after.strategies[0].id).to.equal('keep');
    } catch (e) {
      expect(
        false,
        `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`,
      ).to.equal(true);
    }
  });

  it('listTrackable returns only entities with an enabled strategy', async function () {
    try {
      // With enabled strategy.
      const e1 = await EntityStore.create({ kind: 'person', name: 'Trackable One' });
      await EntityStore.addStrategy(e1.id, {
        id: 's1', source: 'url', identifier: 'https://a.com',
        detector: 'content_hash', schedule: 'daily', priority: 0, enabled: true,
      });
      // Strategy exists but disabled.
      const e2 = await EntityStore.create({ kind: 'person', name: 'Disabled Strat' });
      await EntityStore.addStrategy(e2.id, {
        id: 's2', source: 'url', identifier: 'https://b.com',
        detector: 'content_hash', schedule: 'daily', priority: 0, enabled: false,
      });
      // No strategy at all.
      await EntityStore.create({ kind: 'person', name: 'No Strat' });

      const trackable = await EntityStore.listTrackable();
      const names = trackable.map((e) => e.name);
      expect(names, 'only enabled-strategy entity is trackable').to.include('Trackable One');
      expect(names).to.not.include('Disabled Strat');
      expect(names).to.not.include('No Strat');
    } catch (e) {
      expect(
        false,
        `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`,
      ).to.equal(true);
    }
  });

  it('listByTheme joins via theme_entities (two-query strategy)', async function () {
    try {
      // Inline theme setup (ThemeStore not yet implemented in T2).
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_themes (id, name) VALUES (?, ?)`,
        ['theme-test', 'Test Theme'],
      );
      const inTheme = await EntityStore.create({ kind: 'person', name: 'In Theme' });
      const notInTheme = await EntityStore.create({ kind: 'person', name: 'Not In Theme' });
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_theme_entities (theme_id, entity_id, is_key) VALUES (?, ?, ?)`,
        ['theme-test', inTheme.id, 1],
      );

      const entities = await EntityStore.listByTheme('theme-test');
      const names = entities.map((e) => e.name);
      expect(names, 'only the linked entity').to.include('In Theme');
      expect(names).to.not.include('Not In Theme');

      // Cleanup theme
      await Zotero.DB.queryAsync(`DELETE FROM leadero_themes WHERE id = ?`, ['theme-test']);
    } catch (e) {
      expect(
        false,
        `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`,
      ).to.equal(true);
    }
  });

  it('delete removes the entity (events cascade handled by FK)', async function () {
    try {
      const entity = await EntityStore.create({ kind: 'item', name: 'To Delete' });
      await EntityStore.delete(entity.id);
      const gone = await EntityStore.get(entity.id);
      expect(gone, 'deleted entity is gone').to.equal(null);
    } catch (e) {
      expect(
        false,
        `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`,
      ).to.equal(true);
    }
  });

  it('setStatus / updateLastActive persist', async function () {
    try {
      const entity = await EntityStore.create({ kind: 'person', name: 'Status Person' });
      await EntityStore.setStatus(entity.id, 'active');
      await EntityStore.updateLastActive(entity.id, 1700000000000);

      const fetched = await EntityStore.get(entity.id);
      expect(fetched.status).to.equal('active');
      expect(fetched.lastActiveAt).to.equal(1700000000000);
    } catch (e) {
      expect(
        false,
        `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`,
      ).to.equal(true);
    }
  });
});
