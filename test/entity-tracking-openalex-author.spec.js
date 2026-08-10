const TEST_PREFIX = "TestOA";

// Warm up the esbuild module system: the first import() in a test file returns
// a module namespace with getters referencing undefined (__esm first-call quirk).
// A dummy import here "primes" the system so subsequent imports work correctly.
before(async function () {
  try {
    await import("../src/core/tool/builtin/handlers/academic-search/sources/index.js");
  } catch {
    // Swallow — we only need the side-effect of initializing the module
  }
});

describe("OpenAlex Author/Institution queries", function () {
  this.timeout(15000);

  afterEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_domain_entities WHERE name LIKE ?`,
      [`${TEST_PREFIX}%`],
    );
  });

  it("searchOpenAlexByAuthor applies since date filter", async function () {
    let capturedUrl = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes("openalex.org/works")) {
        capturedUrl = url;
        return {
          status: 200,
          responseText: JSON.stringify({ results: [], meta: { count: 0 } }),
        };
      }
      return originalRequest(method, url, options);
    };

    const { searchOpenAlexByAuthor } =
      await import("../src/core/tool/builtin/handlers/academic-search/sources/index.js");
    const since = new Date("2024-06-01");
    await searchOpenAlexByAuthor({ authorId: "A5023888390", since });

    expect(capturedUrl).to.include("from_publication_date:2024-06-01");

    Zotero.HTTP.request = originalRequest;
  });

  it("searchOpenAlexWorksByInstitution builds correct URL", async function () {
    let capturedUrl = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes("openalex.org/works")) {
        capturedUrl = url;
        return {
          status: 200,
          responseText: JSON.stringify({ results: [], meta: { count: 0 } }),
        };
      }
      return originalRequest(method, url, options);
    };

    const { searchOpenAlexWorksByInstitution } =
      await import("../src/core/tool/builtin/handlers/academic-search/sources/index.js");
    await searchOpenAlexWorksByInstitution({ institutionId: "I40233095" });

    expect(capturedUrl).to.include("author_institutions.id:I40233095");

    Zotero.HTTP.request = originalRequest;
  });

  it("searchOpenAlexByDoi returns single work", async function () {
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes("works/doi:")) {
        return {
          status: 200,
          responseText: JSON.stringify({
            id: "https://openalex.org/W3",
            title: "DOI Paper",
            publication_year: 2024,
            cited_by_count: 100,
            primary_location: { source: { display_name: "Journal" } },
          }),
        };
      }
      return originalRequest(method, url, options);
    };

    const { searchOpenAlexByDoi } =
      await import("../src/core/tool/builtin/handlers/academic-search/sources/index.js");
    const result = await searchOpenAlexByDoi({ doi: "10.1234/test" });

    expect(result?.title).to.equal("DOI Paper");
    expect(result?.citationCount).to.equal(100);

    Zotero.HTTP.request = originalRequest;
  });
});

describe("OpenAlexAuthorClient", function () {
  this.timeout(15000);

  it("fetchWorksByAuthor returns papers since date", async function () {
    let capturedUrl = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes("openalex.org/works") && url.includes("author.id")) {
        capturedUrl = url;
        return {
          status: 200,
          responseText: JSON.stringify({
            results: [
              {
                id: "W1",
                title: "New Paper",
                publication_year: 2024,
                cited_by_count: 5,
                authorships: [],
                primary_location: { source: { display_name: "Journal" } },
              },
            ],
            meta: { count: 1 },
          }),
        };
      }
      return originalRequest(method, url, options);
    };

    const { OpenAlexAuthorClient } =
      await import("../src/core/entityTracking/OpenAlexAuthorClient.js");
    const client = new OpenAlexAuthorClient();
    const papers = await client.fetchWorksByAuthor(
      "A5023888390",
      new Date("2024-06-01"),
    );

    expect(capturedUrl).to.include("from_publication_date:2024-06-01");
    expect(papers).to.have.length(1);

    Zotero.HTTP.request = originalRequest;
  });

  it("fetchWorksByInstitution returns papers", async function () {
    let capturedUrl = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (
        url.includes("openalex.org/works") &&
        url.includes("author_institutions.id")
      ) {
        capturedUrl = url;
        return {
          status: 200,
          responseText: JSON.stringify({
            results: [
              {
                id: "W2",
                title: "Inst Paper",
                publication_year: 2024,
                cited_by_count: 10,
                authorships: [],
                primary_location: { source: { display_name: "Journal" } },
              },
            ],
            meta: { count: 1 },
          }),
        };
      }
      return originalRequest(method, url, options);
    };

    const { OpenAlexAuthorClient } =
      await import("../src/core/entityTracking/OpenAlexAuthorClient.js");
    const client = new OpenAlexAuthorClient();
    const papers = await client.fetchWorksByInstitution("I40233095");

    expect(capturedUrl).to.include("author_institutions.id:I40233095");
    expect(papers).to.have.length(1);

    Zotero.HTTP.request = originalRequest;
  });

  it("enrichByDoi adds metadata to paper", async function () {
    let capturedUrl = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes("openalex.org/works")) {
        capturedUrl = url;
        return {
          status: 200,
          responseText: JSON.stringify({
            id: "https://openalex.org/W3",
            title: "Enriched Paper",
            publication_year: 2024,
            cited_by_count: 99,
            primary_location: { source: { display_name: "Rich Journal" } },
            biblio: {
              volume: "10",
              issue: "2",
              first_page: "100",
              last_page: "120",
            },
          }),
        };
      }
      return originalRequest(method, url, options);
    };

    const { OpenAlexAuthorClient } =
      await import("../src/core/entityTracking/OpenAlexAuthorClient.js");
    const client = new OpenAlexAuthorClient();
    const enriched = await client.enrichByDoi("10.rich/test");

    expect(capturedUrl).to.include("doi:");
    expect(enriched?.citationCount).to.equal(99);
    expect(enriched?.journalName).to.equal("Rich Journal");
    expect(enriched?.volume).to.equal("10");

    Zotero.HTTP.request = originalRequest;
  });
});
