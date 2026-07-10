const TEST_PREFIX = 'TestTrack';

describe('EntityTracker', function () {
  this.timeout(30000);

  let entityId;
  const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);

  afterEach(function () {
    Zotero.HTTP.request = originalRequest;
  });

  beforeEach(async function () {
    try {
      const { default: domainSchema } = await import('../src/core/discovery/DomainSchema.js');
      await domainSchema.initialize();

      const { default: store } = await import('../src/core/discovery/DomainEntityStore.js');
      const domain = await store.createDomain({ name: `${TEST_PREFIX}Domain`, seedKeywords: ['test'] });
      const entity = await store.addEntity({
        domainId: domain.id,
        entityType: 'researcher',
        name: `${TEST_PREFIX} Author`,
        description: 'Test researcher for tracking',
        metadata: {
          orcid: '0000-0001-9999-9999',
          tracking: {
            source: 'orcid',
            identifier: '0000-0001-9999-9999',
            lastSeenDate: '2023-01-01',
            lastCheckedAt: 0,
            status: 'active',
          }
        }
      });
      entityId = entity.id;
    } catch (e) {
      expect(false, `beforeEach failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`).to.equal(true);
    }
  });

  afterEach(async function () {
    const { default: store } = await import('../src/core/discovery/DomainEntityStore.js');
    const domains = await store.listDomains();
    const domain = domains.find(d => d.name === `${TEST_PREFIX}Domain`);
    if (domain) {
      await store.deleteDomain(domain.id);
    }
  });

  it('returns TrackResult with new papers from ORCID', async function () {
    try {
      const mockOrcidResponse = JSON.stringify({
        group: [{
          'work-summary': [
            {
              title: { title: `${TEST_PREFIX} New Paper 1` },
              'publication-date': { year: { value: '2024' }, month: { value: '07' }, day: { value: '01' } },
              'external-ids': { 'external-id': [{ 'external-id-type': 'doi', 'external-id-value': '10.1234/track.1' }] },
              path: '/work/111'
            },
            {
              title: { title: `${TEST_PREFIX} Old Paper` },
              'publication-date': { year: { value: '2023' }, month: { value: '01' }, day: { value: '01' } },
              'external-ids': { 'external-id': [] },
              path: '/work/222'
            }
          ]
        }]
      });

      Zotero.HTTP.request = function (method, url, options) {
        if (url.includes('orcid.org')) {
          return { status: 200, responseText: mockOrcidResponse };
        }
        if (url.includes('openalex.org/works/doi')) {
          return {
            status: 200,
            responseText: JSON.stringify({
              id: 'https://openalex.org/W1',
              title: `${TEST_PREFIX} New Paper 1`,
              publication_year: 2024,
              cited_by_count: 5,
              primary_location: { source: { display_name: 'Test Journal' } },
            })
          };
        }
        return originalRequest(method, url, options);
      };

      const { EntityTracker } = await import('../src/core/entityTracking/EntityTracker.js');
      const tracker = new EntityTracker();
      const result = await tracker.check(entityId);

      expect(result.added).to.equal(1);
      expect(result.newPapers).to.have.length(1);
      expect(result.newPapers[0].title).to.equal(`${TEST_PREFIX} New Paper 1`);
      expect(result.error).to.be.undefined;
    } catch (e) {
      expect(false, `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`).to.equal(true);
    }
  });

  it('updates entity metadata.tracking after successful check', async function () {
    try {
      const mockOrcidResponse = JSON.stringify({
        group: [{
          'work-summary': [
            {
              title: { title: `${TEST_PREFIX} Paper` },
              'publication-date': { year: { value: '2024' }, month: { value: '07' }, day: { value: '01' } },
              'external-ids': { 'external-id': [] },
              path: '/work/111'
            }
          ]
        }]
      });

      Zotero.HTTP.request = function (method, url, options) {
        if (url.includes('orcid.org')) {
          return { status: 200, responseText: mockOrcidResponse };
        }
        return originalRequest(method, url, options);
      };

      const { EntityTracker } = await import('../src/core/entityTracking/EntityTracker.js');
      const tracker = new EntityTracker();
      await tracker.check(entityId);

      const { default: store } = await import('../src/core/discovery/DomainEntityStore.js');
      const entity = await store.getEntity(entityId);
      const tracking = JSON.parse(entity.metadata).tracking;

      expect(tracking.lastSeenDate).to.equal('2024-07-01');
      expect(tracking.lastCheckedAt).to.be.a('number');
      expect(tracking.status).to.equal('active');
    } catch (e) {
      expect(false, `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`).to.equal(true);
    }
  });

  it('creates DomainActivity for new papers', async function () {
    try {
      const mockOrcidResponse = JSON.stringify({
        group: [{
          'work-summary': [
            {
              title: { title: `${TEST_PREFIX} Activity Paper` },
              'publication-date': { year: { value: '2024' }, month: { value: '07' }, day: { value: '01' } },
              'external-ids': { 'external-id': [] },
              path: '/work/111'
            }
          ]
        }]
      });

      Zotero.HTTP.request = function (method, url, options) {
        if (url.includes('orcid.org')) {
          return { status: 200, responseText: mockOrcidResponse };
        }
        return originalRequest(method, url, options);
      };

      const { EntityTracker } = await import('../src/core/entityTracking/EntityTracker.js');
      const tracker = new EntityTracker();
      await tracker.check(entityId);

      const { default: store } = await import('../src/core/discovery/DomainEntityStore.js');
      const domains = await store.listDomains();
      const d = domains.find(d => d.name === `${TEST_PREFIX}Domain`);
      const activities = await store.getActivities(d.id);
      const newPubActivities = activities.items.filter(a => a.activity_type === 'new_publication');

      expect(newPubActivities).to.have.length(1);
      expect(newPubActivities[0].title).to.include(`${TEST_PREFIX} Author`);
      expect(newPubActivities[0].title).to.include(`${TEST_PREFIX} Activity Paper`);
    } catch (e) {
      expect(false, `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`).to.equal(true);
    }
  });

  it('returns error when entity has no tracking source', async function () {
    try {
      const { default: store } = await import('../src/core/discovery/DomainEntityStore.js');
      await store.updateEntity(entityId, {
        metadata: JSON.stringify({ orcid: '0000-0001-9999-9999' })
      });

      const { EntityTracker } = await import('../src/core/entityTracking/EntityTracker.js');
      const tracker = new EntityTracker();
      const result = await tracker.check(entityId);

      expect(result.error).to.include('no tracking source');
      expect(result.added).to.equal(0);
    } catch (e) {
      expect(false, `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`).to.equal(true);
    }
  });
});
