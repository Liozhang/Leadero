/**
 * ThemeStore — view-only entity grouping + research-backflow cursor.
 *
 * Verifies theme CRUD, theme↔entity association (idempotent attach, is_key),
 * detach does NOT delete the entity, and setLastResearchAt (the T7 cursor).
 */

describe('Unified Tracking — ThemeStore', function () {
  this.timeout(30000);

  let ThemeStore;

  before(async function () {
    ThemeStore = (await import('../src/core/tracking/ThemeStore.js')).default;
    const { default: trackingSchema } = await import(
      '../src/core/tracking/schema/TrackingSchema.js'
    );
    await trackingSchema.initialize();
    await ThemeStore.initialize();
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

  /** Helper: insert a bare entity row and return its id. */
  async function makeEntity(name) {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_entities (kind, name) VALUES ('person', ?)`,
      [name],
    );
    const rows = await Zotero.DB.queryAsync(
      `SELECT id FROM leadero_entities WHERE name = ? ORDER BY id DESC LIMIT 1`,
      [name],
    );
    return (((rows ?? [])[0]) || {}).id;
  }

  it('create + get round-trips scalar + JSON fields', async function () {
    try {
      const theme = await ThemeStore.create({
        id: 'theme-1',
        name: 'Deep Learning',
        seedKeywords: ['transformer', 'attention'],
        seedPaperIds: [101, 102],
        scope: 'ML architectures',
        collectionId: 55,
        config: { color: 'blue' },
      });
      expect(theme.id).to.equal('theme-1');

      const fetched = await ThemeStore.get('theme-1');
      expect(fetched.name).to.equal('Deep Learning');
      expect(fetched.seedKeywords, 'seedKeywords round-trip').to.deep.equal(['transformer', 'attention']);
      expect(fetched.seedPaperIds, 'seedPaperIds round-trip').to.deep.equal([101, 102]);
      expect(fetched.scope).to.equal('ML architectures');
      expect(fetched.collectionId).to.equal(55);
      expect(fetched.config.color).to.equal('blue');
      expect(fetched.lastResearchAt, 'no research yet').to.equal(undefined);
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('attachEntity is idempotent and updates is_key on re-attach', async function () {
    try {
      await ThemeStore.create({ id: 'theme-2', name: 'T2' });
      const eid = await makeEntity('Person A');

      await ThemeStore.attachEntity('theme-2', eid, false);
      let links = await ThemeStore.listLinks('theme-2');
      expect(links, 'one link').to.have.lengthOf(1);
      expect(links[0].isKey).to.equal(false);

      // Re-attach as key — should update, not duplicate.
      await ThemeStore.attachEntity('theme-2', eid, true);
      links = await ThemeStore.listLinks('theme-2');
      expect(links, 'still one link (idempotent)').to.have.lengthOf(1);
      expect(links[0].isKey, 'is_key updated').to.equal(true);
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('detachEntity removes link but entity survives (entity is global)', async function () {
    try {
      await ThemeStore.create({ id: 'theme-3', name: 'T3' });
      const eid = await makeEntity('Person B');
      await ThemeStore.attachEntity('theme-3', eid);

      await ThemeStore.detachEntity('theme-3', eid);

      const ids = await ThemeStore.listEntityIds('theme-3');
      expect(ids, 'link gone').to.have.lengthOf(0);

      // Entity itself still exists (NOT deleted by detach).
      const entityRows = await Zotero.DB.queryAsync(
        `SELECT id FROM leadero_entities WHERE id = ?`,
        [eid],
      );
      expect((((entityRows ?? [])[0]) || {}).id, 'entity survives detach').to.equal(eid);
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('listKeyEntityIds returns only is_key=1 entities', async function () {
    try {
      await ThemeStore.create({ id: 'theme-4', name: 'T4' });
      const e1 = await makeEntity('Key Person');
      const e2 = await makeEntity('Regular Person');
      await ThemeStore.attachEntity('theme-4', e1, true);
      await ThemeStore.attachEntity('theme-4', e2, false);

      const keyIds = await ThemeStore.listKeyEntityIds('theme-4');
      expect(keyIds, 'only the key one').to.deep.equal([e1]);

      const allIds = await ThemeStore.listEntityIds('theme-4');
      expect(allIds.sort()).to.deep.equal([e1, e2].sort());
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('★ setLastResearchAt persists the backflow cursor (T7)', async function () {
    try {
      await ThemeStore.create({ id: 'theme-5', name: 'T5' });
      expect((await ThemeStore.get('theme-5')).lastResearchAt).to.equal(undefined);

      await ThemeStore.setLastResearchAt('theme-5', 1700000000000);
      const after = await ThemeStore.get('theme-5');
      expect(after.lastResearchAt, 'cursor persisted').to.equal(1700000000000);

      // Bump forward.
      await ThemeStore.setLastResearchAt('theme-5', 1700000005000);
      expect((await ThemeStore.get('theme-5')).lastResearchAt).to.equal(1700000005000);
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('delete removes theme and cascades to links', async function () {
    try {
      await ThemeStore.create({ id: 'theme-6', name: 'T6' });
      const eid = await makeEntity('Person C');
      await ThemeStore.attachEntity('theme-6', eid);

      await ThemeStore.delete('theme-6');
      expect(await ThemeStore.get('theme-6'), 'theme gone').to.equal(null);

      // Links cascade-deleted.
      const linkRows = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS cnt FROM leadero_theme_entities WHERE theme_id = ?`,
        ['theme-6'],
      );
      expect((((linkRows ?? [])[0]) || {}).cnt, 'links cascaded').to.equal(0);
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('update patches individual fields', async function () {
    try {
      await ThemeStore.create({ id: 'theme-7', name: 'Original', scope: 'old scope' });
      await ThemeStore.update('theme-7', { name: 'Renamed', collectionId: 99 });

      const fetched = await ThemeStore.get('theme-7');
      expect(fetched.name, 'name updated').to.equal('Renamed');
      expect(fetched.collectionId, 'collectionId updated').to.equal(99);
      expect(fetched.scope, 'untouched field preserved').to.equal('old scope');
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });
});
