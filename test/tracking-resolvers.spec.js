/**
 * Phase 2 — Resolver + ConflictResolver logic tests.
 *
 * These test pure logic (no network): disambiguation scoring is hard to test
 * against live OpenAlex, so we test the ConflictResolver dedup/merge and the
 * resolver type-routing. Live resolver calls are smoke-tested only.
 */

describe('Phase 2 — ConflictResolver (multi-source dedup)', function () {
  this.timeout(10000);

  let conflictResolver;

  before(async function () {
    conflictResolver = await import('../src/core/tracking/registry/ConflictResolver.js');
  });

  it('mergeIncrementalResults dedups by DOI across sources', function () {
    const paper = { title: 'Same Paper', doi: '10.1000/abc', year: 2026, url: 'https://x' };
    const results = [
      {
        result: { changed: true, changeType: 'new_publication', summary: 'from orcid', detail: { paper }, newCursor: '2026-01-01' },
        strategyIdx: 0, source: 'orcid',
      },
      {
        // Same DOI from OpenAlex — must be deduped, not duplicated.
        result: { changed: true, changeType: 'new_publication', summary: 'from openalex', detail: { paper }, newCursor: '2026-02-01' },
        strategyIdx: 1, source: 'openalex_author',
      },
    ];
    const merged = conflictResolver.mergeIncrementalResults(results);
    expect(merged.events, 'deduped to 1 event').to.have.lengthOf(1);
    expect(merged.anyChanged).to.equal(true);
    expect(merged.maxCursor, 'max cursor across sources').to.equal('2026-02-01');
    // Source attribution merged.
    expect(merged.events[0].detail.sources, 'both sources recorded').to.have.members(['orcid', 'openalex_author']);
  });

  it('mergeIncrementalResults keeps distinct papers (different DOIs)', function () {
    const results = [
      {
        result: { changed: true, changeType: 'new_publication', summary: 'paper A', detail: { paper: { title: 'Paper A', doi: '10.1/a' } }, newCursor: '2026-01-01' },
        strategyIdx: 0, source: 'orcid',
      },
      {
        result: { changed: true, changeType: 'new_publication', summary: 'paper B', detail: { paper: { title: 'Paper B', doi: '10.1/b' } }, newCursor: '2026-02-01' },
        strategyIdx: 0, source: 'orcid',
      },
    ];
    const merged = conflictResolver.mergeIncrementalResults(results);
    expect(merged.events, 'two distinct events').to.have.lengthOf(2);
  });

  it('mergeIncrementalResults falls back to title dedup when no DOI', function () {
    const title = 'A Very Long And Specific Paper Title Here';
    const results = [
      {
        result: { changed: true, changeType: 'new_publication', summary: 'src1', detail: { paper: { title } }, newCursor: '' },
        strategyIdx: 0, source: 'orcid',
      },
      {
        result: { changed: true, changeType: 'new_publication', summary: 'src2', detail: { paper: { title } }, newCursor: '' },
        strategyIdx: 1, source: 'openalex_author',
      },
    ];
    const merged = conflictResolver.mergeIncrementalResults(results);
    expect(merged.events, 'title-deduped to 1').to.have.lengthOf(1);
  });

  it('mergeIncrementalResults ignores unchanged results', function () {
    const results = [
      { result: { changed: false, changeType: 'new_publication', summary: '', newCursor: '2026-01-01' }, strategyIdx: 0, source: 'orcid' },
      { result: { changed: true, changeType: 'new_publication', summary: 'new', detail: { paper: { title: 'X', doi: '10.1/x' } }, newCursor: '2026-02-01' }, strategyIdx: 1, source: 'openalex_author' },
    ];
    const merged = conflictResolver.mergeIncrementalResults(results);
    expect(merged.events, 'only the changed one').to.have.lengthOf(1);
    expect(merged.anyChanged).to.equal(true);
  });

  it('pickAuthoritativeSnapshot flags conflict when sources disagree', function () {
    const results = [
      { result: { changed: true, changeType: 'content', summary: 'changed', detail: {}, newCursor: 'hash1' }, strategyIdx: 0, source: 'url', authority: 0.9 },
      { result: { changed: false, changeType: 'content', summary: '', newCursor: 'hash0' }, strategyIdx: 1, source: 'url2', authority: 0.5 },
    ];
    const picked = conflictResolver.pickAuthoritativeSnapshot(results);
    expect(picked.events, 'one event from the changed source').to.have.lengthOf(1);
    expect(picked.events[0].detail.conflict, 'conflict flagged (disagreement)').to.equal(true);
  });

  it('pickAuthoritativeSnapshot returns empty when no source changed', function () {
    const results = [
      { result: { changed: false, changeType: 'content', summary: '', newCursor: 'hash0' }, strategyIdx: 0, source: 'url', authority: 0.9 },
    ];
    const picked = conflictResolver.pickAuthoritativeSnapshot(results);
    expect(picked.events, 'no events').to.have.lengthOf(0);
    expect(picked.anyChanged).to.equal(false);
  });
});

describe('Phase 2 — resolveEntity routing (logic only)', function () {
  this.timeout(10000);

  let resolveEntity;

  before(async function () {
    resolveEntity = (await import('../src/core/tracking/registry/resolvers/resolveEntity.js')).resolveEntity;
  });

  it('returns empty strategies for unresolvable kind (method)', async function () {
    try {
      const result = await resolveEntity({
        id: 1, kind: 'method', name: 'Some Method', strategies: [], status: 'idle', source: 'ai',
      });
      expect(result.strategies, 'methods have no resolver').to.have.lengthOf(0);
      expect(result.autoEnable).to.equal(false);
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('returns empty for empty name', async function () {
    try {
      const result = await resolveEntity({
        id: 1, kind: 'person', name: '', strategies: [], status: 'idle', source: 'ai',
      });
      expect(result.strategies).to.have.lengthOf(0);
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });
});
