const TEST_PREFIX = 'TestOA';

// Warm up the esbuild module system: the first import() in a test file returns
// a module namespace with getters referencing undefined (__esm first-call quirk).
// A dummy import here "primes" the system so subsequent imports work correctly.
let _warmup = false;
before(async function () {
  try {
    await import('../src/core/tool/builtin/handlers/academic-search/sources.js');
    _warmup = true;
  } catch (e) {
    // Swallow — we only need the side-effect of initializing the module
  }
});

describe('OpenAlex Author/Institution queries', function () {
  this.timeout(15000);

  afterEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_domain_entities WHERE name LIKE ?`,
      [`${TEST_PREFIX}%`]
    );
  });

  it('searchOpenAlexByAuthor applies since date filter', async function () {
    let capturedUrl = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('openalex.org/works')) {
        capturedUrl = url;
        return { status: 200, responseText: JSON.stringify({ results: [], meta: { count: 0 } }) };
      }
      return originalRequest(method, url, options);
    };

    const { searchOpenAlexByAuthor } = await import('../src/core/tool/builtin/handlers/academic-search/sources.js');
    const since = new Date('2024-06-01');
    await searchOpenAlexByAuthor({ authorId: 'A5023888390', since });

    expect(capturedUrl).to.include('from_publication_date:2024-06-01');

    Zotero.HTTP.request = originalRequest;
  });

  it('searchOpenAlexWorksByInstitution builds correct URL', async function () {
    let capturedUrl = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('openalex.org/works')) {
        capturedUrl = url;
        return { status: 200, responseText: JSON.stringify({ results: [], meta: { count: 0 } }) };
      }
      return originalRequest(method, url, options);
    };

    const { searchOpenAlexWorksByInstitution } = await import('../src/core/tool/builtin/handlers/academic-search/sources.js');
    await searchOpenAlexWorksByInstitution({ institutionId: 'I40233095' });

    expect(capturedUrl).to.include('author_institutions.id:I40233095');

    Zotero.HTTP.request = originalRequest;
  });

  it('searchOpenAlexByDoi returns single work', async function () {
    let capturedUrl = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes('works/doi:')) {
        capturedUrl = url;
        return {
          status: 200,
          responseText: JSON.stringify({
            id: 'https://openalex.org/W3',
            title: 'DOI Paper',
            publication_year: 2024,
            cited_by_count: 100,
            primary_location: { source: { display_name: 'Journal' } },
          })
        };
      }
      return originalRequest(method, url, options);
    };

    const { searchOpenAlexByDoi } = await import('../src/core/tool/builtin/handlers/academic-search/sources.js');
    const result = await searchOpenAlexByDoi({ doi: '10.1234/test' });

    expect(result?.title).to.equal('DOI Paper');
    expect(result?.citationCount).to.equal(100);

    Zotero.HTTP.request = originalRequest;
  });
});
