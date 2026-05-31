/**
 * Unit tests for PubMedCentralClient
 *
 * Covers: queryPubMedCentral — esearch with/without results,
 * HTTP errors, verifyPdfUrl integration, JSON parse failure.
 *
 * Note: verifyPdfUrl calls Zotero.HTTP.request internally,
 * so we stub Zotero.HTTP.request and make it return different
 * responses based on URL (esearch vs HEAD/GET for verify).
 */

import { expect } from "chai";
import sinon from "sinon";
import { queryPubMedCentral } from "../../src/core/metadata/PubMedCentralClient";

describe("PubMedCentralClient", () => {
  let sandbox: sinon.SinonSandbox;
  let httpStub: sinon.SinonStub;

  /**
   * Helper: configure httpStub with esearch response + optional verifyPdfUrl behavior.
   * verifyPdfUrl calls Zotero.HTTP.request with "HEAD" then "GET" on the PMC URL.
   */
  function setupHttp(esearchResult: any, pdfValid = true) {
    httpStub.callsFake((method: string, url: string) => {
      if (url.includes("eutils.ncbi.nlm.nih.gov")) {
        return Promise.resolve(esearchResult);
      }
      // verifyPdfUrl HEAD/GET on PMC URL
      if (url.includes("/pmc/articles/")) {
        if (pdfValid) {
          return Promise.resolve({
            status: 200,
            getResponseHeader: () => "application/pdf",
          });
        }
        return Promise.resolve({
          status: 404,
          getResponseHeader: () => "text/html",
        });
      }
      return Promise.resolve({ status: 404 });
    });
  }

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    httpStub = sandbox.stub((globalThis as any).Zotero.HTTP, "request");
  });

  afterEach(() => {
    sandbox.restore();
  });

  it("should return PDF URL when esearch has results and PDF is valid", async () => {
    setupHttp({
      status: 200,
      responseText: JSON.stringify({
        esearchresult: { idlist: ["PMC1234567"] },
      }),
    }, true);

    const result = await queryPubMedCentral("10.1234/test");
    expect(result).to.not.be.null;
    expect(result!.source).to.equal("PubMed Central");
    expect(result!.url).to.include("PMC1234567");
  });

  it("should return null when esearch has no results", async () => {
    setupHttp({
      status: 200,
      responseText: JSON.stringify({
        esearchresult: { idlist: [] },
      }),
    });

    const result = await queryPubMedCentral("10.1234/unknown");
    expect(result).to.be.null;
  });

  it("should return null when idlist is missing", async () => {
    setupHttp({
      status: 200,
      responseText: JSON.stringify({
        esearchresult: {},
      }),
    });

    const result = await queryPubMedCentral("10.1234/test");
    expect(result).to.be.null;
  });

  it("should return null on HTTP non-200", async () => {
    setupHttp({ status: 500, responseText: "" });

    const result = await queryPubMedCentral("10.1234/test");
    expect(result).to.be.null;
  });

  it("should return null on empty responseText", async () => {
    setupHttp({ status: 200, responseText: null });

    const result = await queryPubMedCentral("10.1234/test");
    expect(result).to.be.null;
  });

  it("should return null on JSON parse failure", async () => {
    setupHttp({
      status: 200,
      responseText: "not json",
    });

    const result = await queryPubMedCentral("10.1234/test");
    expect(result).to.be.null;
  });

  it("should return null when verifyPdfUrl fails", async () => {
    setupHttp({
      status: 200,
      responseText: JSON.stringify({
        esearchresult: { idlist: ["PMC9999999"] },
      }),
    }, false); // PDF not valid

    const result = await queryPubMedCentral("10.1234/test");
    expect(result).to.be.null;
  });

  it("should return null on HTTP exception", async () => {
    httpStub.rejects(new Error("Network error"));

    const result = await queryPubMedCentral("10.1234/test");
    expect(result).to.be.null;
  });

  it("should use first PMC ID from idlist", async () => {
    setupHttp({
      status: 200,
      responseText: JSON.stringify({
        esearchresult: { idlist: ["PMC111", "PMC222"] },
      }),
    }, true);

    const result = await queryPubMedCentral("10.1234/test");
    expect(result!.url).to.include("PMC111");
    expect(result!.url).to.not.include("PMC222");
  });

  it("should call esearch with correct URL", async () => {
    setupHttp({
      status: 200,
      responseText: JSON.stringify({
        esearchresult: { idlist: [] },
      }),
    });

    await queryPubMedCentral("10.1234/test-doi");
    expect(httpStub.called).to.be.true;
    const firstCall = httpStub.firstCall.args;
    expect(firstCall[0]).to.equal("GET");
    expect(firstCall[1]).to.include("eutils.ncbi.nlm.nih.gov");
    expect(firstCall[1]).to.include(encodeURIComponent("10.1234/test-doi"));
  });
});
