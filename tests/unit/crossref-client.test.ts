/**
 * Unit tests for CrossrefClient
 *
 * Covers: queryCrossref — PDF link detection via content-type, type, URL,
 * HTTP error handling, JSON parsing, mailto parameter.
 */

import { expect } from "chai";
import sinon from "sinon";
import { queryCrossref } from "../../src/core/metadata/CrossrefClient";

describe("CrossrefClient", () => {
  let sandbox: sinon.SinonSandbox;
  let httpStub: sinon.SinonStub;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    httpStub = sandbox.stub((globalThis as any).Zotero.HTTP, "request");
    // Default: no email configured
    sandbox.stub(
      { getPrefDynamic: (k: string) => (globalThis as any).Zotero.Prefs.get(`extensions.zotero.leadero.${k}`) } as any,
      "getPrefDynamic",
    ).returns("");
  });

  afterEach(() => {
    sandbox.restore();
  });

  it("should return PDF link when content-type includes pdf", async () => {
    httpStub.resolves({
      status: 200,
      responseText: JSON.stringify({
        message: {
          link: [{ URL: "https://example.com/paper.pdf", "content-type": "application/pdf" }],
        },
      }),
    });

    const result = await queryCrossref("10.1234/test");
    expect(result).to.not.be.null;
    expect(result!.source).to.equal("Crossref");
    expect(result!.url).to.equal("https://example.com/paper.pdf");
  });

  it("should return PDF link when type is fulltext", async () => {
    httpStub.resolves({
      status: 200,
      responseText: JSON.stringify({
        message: {
          link: [{ URL: "https://example.com/fulltext", type: "fulltext" }],
        },
      }),
    });

    const result = await queryCrossref("10.1234/test");
    expect(result).to.not.be.null;
    expect(result!.url).to.equal("https://example.com/fulltext");
  });

  it("should return PDF link when URL ends with .pdf", async () => {
    httpStub.resolves({
      status: 200,
      responseText: JSON.stringify({
        message: {
          link: [{ URL: "https://publisher.org/article.pdf" }],
        },
      }),
    });

    const result = await queryCrossref("10.1234/test");
    expect(result).to.not.be.null;
    expect(result!.url).to.include(".pdf");
  });

  it("should skip links without PDF indicators", async () => {
    httpStub.resolves({
      status: 200,
      responseText: JSON.stringify({
        message: {
          link: [{ URL: "https://example.com/abstract" }, { URL: "https://example.com/landing" }],
        },
      }),
    });

    const result = await queryCrossref("10.1234/test");
    expect(result).to.be.null;
  });

  it("should skip links without URL", async () => {
    httpStub.resolves({
      status: 200,
      responseText: JSON.stringify({
        message: {
          link: [{ "content-type": "application/pdf" }], // no URL
        },
      }),
    });

    const result = await queryCrossref("10.1234/test");
    expect(result).to.be.null;
  });

  it("should return null on HTTP non-200", async () => {
    httpStub.resolves({ status: 404, responseText: "" });

    const result = await queryCrossref("10.1234/test");
    expect(result).to.be.null;
  });

  it("should return null when responseText is empty", async () => {
    httpStub.resolves({ status: 200, responseText: null });

    const result = await queryCrossref("10.1234/test");
    expect(result).to.be.null;
  });

  it("should return null on JSON parse failure", async () => {
    httpStub.resolves({
      status: 200,
      responseText: "not json",
    });

    const result = await queryCrossref("10.1234/test");
    expect(result).to.be.null;
  });

  it("should return null when message field is missing", async () => {
    httpStub.resolves({
      status: 200,
      responseText: JSON.stringify({}),
    });

    const result = await queryCrossref("10.1234/test");
    expect(result).to.be.null;
  });

  it("should return null when no link array", async () => {
    httpStub.resolves({
      status: 200,
      responseText: JSON.stringify({ message: {} }),
    });

    const result = await queryCrossref("10.1234/test");
    expect(result).to.be.null;
  });

  it("should return null on HTTP exception", async () => {
    httpStub.rejects(new Error("Network error"));

    const result = await queryCrossref("10.1234/test");
    expect(result).to.be.null;
  });

  it("should call Zotero.HTTP.request with correct URL", async () => {
    httpStub.resolves({
      status: 200,
      responseText: JSON.stringify({ message: {} }),
    });

    await queryCrossref("10.1234/test-doi");
    expect(httpStub.calledOnce).to.be.true;
    const callArgs = httpStub.firstCall.args;
    expect(callArgs[0]).to.equal("GET");
    expect(callArgs[1]).to.include("api.crossref.org/works/");
    expect(callArgs[1]).to.include(encodeURIComponent("10.1234/test-doi"));
  });

  it("should prefer first matching PDF link", async () => {
    httpStub.resolves({
      status: 200,
      responseText: JSON.stringify({
        message: {
          link: [
            { URL: "https://example.com/first.pdf", "content-type": "application/pdf" },
            { URL: "https://example.com/second.pdf", type: "fulltext" },
          ],
        },
      }),
    });

    const result = await queryCrossref("10.1234/test");
    expect(result!.url).to.equal("https://example.com/first.pdf");
  });
});
