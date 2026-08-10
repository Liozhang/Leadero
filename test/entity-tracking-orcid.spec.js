describe("ORCIDClient", function () {
  this.timeout(15000);

  it("parses works from mock ORCID response", async function () {
    const mockResponse = JSON.stringify({
      group: [
        {
          "work-summary": [
            {
              title: { title: "Test Paper 1" },
              "publication-date": {
                year: { value: "2024" },
                month: { value: "06" },
                day: { value: "15" },
              },
              "external-ids": {
                "external-id": [
                  {
                    "external-id-type": "doi",
                    "external-id-value": "10.1234/test.1",
                  },
                ],
              },
              path: "/work/12345678",
            },
            {
              title: { title: "Test Paper 2" },
              "publication-date": {
                year: { value: "2023" },
                month: { value: "01" },
              },
              "external-ids": { "external-id": [] },
              path: "/work/87654321",
            },
          ],
        },
      ],
    });

    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes("orcid.org")) {
        return { status: 200, responseText: mockResponse };
      }
      return originalRequest(method, url, options);
    };

    const { ORCIDClient } =
      await import("../src/core/entityTracking/ORCIDClient.js");
    const works = await ORCIDClient.fetchWorks("0000-0001-2345-6789");

    expect(works).to.have.length(2);
    expect(works[0].doi).to.equal("10.1234/test.1");
    expect(works[0].publicationDate).to.equal("2024-06-15");
    expect(works[0].title).to.equal("Test Paper 1");
    expect(works[1].publicationDate).to.equal("2023-01-01");
    expect(works[1].doi).to.be.undefined;

    Zotero.HTTP.request = originalRequest;
  });

  it("returns empty array on HTTP error", async function () {
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes("orcid.org")) {
        return { status: 429, responseText: "" };
      }
      return originalRequest(method, url, options);
    };

    const { ORCIDClient } =
      await import("../src/core/entityTracking/ORCIDClient.js");
    const works = await ORCIDClient.fetchWorks("0000-0001-2345-6789");
    expect(works).to.have.length(0);

    Zotero.HTTP.request = originalRequest;
  });

  it("includes access token in header when provided", async function () {
    let capturedHeaders = null;
    const originalRequest = Zotero.HTTP.request.bind(Zotero.HTTP);
    Zotero.HTTP.request = function (method, url, options) {
      if (url.includes("orcid.org")) {
        capturedHeaders = options?.headers || {};
        return { status: 200, responseText: JSON.stringify({ group: [] }) };
      }
      return originalRequest(method, url, options);
    };

    const { ORCIDClient } =
      await import("../src/core/entityTracking/ORCIDClient.js");
    await ORCIDClient.fetchWorks(
      "0000-0001-2345-6789",
      undefined,
      "test-token-123",
    );
    expect(capturedHeaders?.Authorization).to.equal("Bearer test-token-123");

    Zotero.HTTP.request = originalRequest;
  });
});
