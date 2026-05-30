import "../setup";
import { expect } from "chai";
import sinon from "sinon";
import providerHealthChecker from "../../src/core/search/ProviderHealthChecker";

const PFX = "extensions.zotero.leadero.";

describe("ProviderHealthChecker", () => {
  let httpStub: sinon.SinonStub;

  beforeEach(() => {
    providerHealthChecker.status.clear();
    httpStub = sinon.stub(Zotero.HTTP, "request");
  });

  afterEach(() => {
    httpStub.restore();
  });

  // ---------------------------------------------------------------------------
  // runAllTests — skip providers with empty API keys
  // ---------------------------------------------------------------------------
  describe("runAllTests()", () => {
    it("should skip providers whose API key is empty", async () => {
      // Only serpapi has a key; others are empty
      (Zotero.Prefs as any).set(`${PFX}search.web.serpapi.apiKey`, "sk-test-123", true);
      httpStub.resolves({ status: 200 });

      await providerHealthChecker.runAllTests();

      // serpapi was the only call made
      expect(httpStub.calledOnce).to.be.true;
      expect(httpStub.firstCall.args[1]).to.include("serpapi.com");
      expect(providerHealthChecker.getStatus("serpapi")).to.equal("ok");

      // Providers without keys remain "untested"
      expect(providerHealthChecker.getStatus("serper")).to.equal("untested");
      expect(providerHealthChecker.getStatus("brave")).to.equal("untested");

      (Zotero.Prefs as any).clear(`${PFX}search.web.serpapi.apiKey`, true);
    });

    it("should mark provider unreachable when HTTP request fails", async () => {
      (Zotero.Prefs as any).set(`${PFX}search.web.serper.apiKey`, "key", true);
      httpStub.rejects(new Error("network error"));

      await providerHealthChecker.runAllTests();

      expect(providerHealthChecker.getStatus("serper")).to.equal("unreachable");

      (Zotero.Prefs as any).clear(`${PFX}search.web.serper.apiKey`, true);
    });

    it("should mark provider unreachable when HTTP status >= 400", async () => {
      (Zotero.Prefs as any).set(`${PFX}search.web.tavily.apiKey`, "key", true);
      httpStub.resolves({ status: 401 });

      await providerHealthChecker.runAllTests();

      expect(providerHealthChecker.getStatus("tavily")).to.equal("unreachable");

      (Zotero.Prefs as any).clear(`${PFX}search.web.tavily.apiKey`, true);
    });

    it("should mark provider ok when HTTP returns 2xx", async () => {
      (Zotero.Prefs as any).set(`${PFX}search.web.brave.apiKey`, "key", true);
      httpStub.resolves({ status: 200 });

      await providerHealthChecker.runAllTests();

      expect(providerHealthChecker.getStatus("brave")).to.equal("ok");

      (Zotero.Prefs as any).clear(`${PFX}search.web.brave.apiKey`, true);
    });
  });

  // ---------------------------------------------------------------------------
  // getUnavailableProviders / getAvailableWebProviders
  // ---------------------------------------------------------------------------
  describe("getUnavailableProviders()", () => {
    it("should return unreachable providers only", async () => {
      (Zotero.Prefs as any).set(`${PFX}search.web.serpapi.apiKey`, "a", true);
      (Zotero.Prefs as any).set(`${PFX}search.web.serper.apiKey`, "b", true);

      // serpapi succeeds, serper fails
      httpStub.callsFake((_method: string, url: string) => {
        if (url.includes("serpapi")) return Promise.resolve({ status: 200 });
        return Promise.reject(new Error("fail"));
      });

      await providerHealthChecker.runAllTests();

      const unavail = providerHealthChecker.getUnavailableProviders();
      expect(unavail).to.include("serper");
      expect(unavail).to.not.include("serpapi");

      (Zotero.Prefs as any).clear(`${PFX}search.web.serpapi.apiKey`, true);
      (Zotero.Prefs as any).clear(`${PFX}search.web.serper.apiKey`, true);
    });
  });

  describe("getAvailableWebProviders()", () => {
    it("should return only web providers with ok status", async () => {
      (Zotero.Prefs as any).set(`${PFX}search.web.bing.apiKey`, "k", true);
      (Zotero.Prefs as any).set(`${PFX}apis.dimensions.apiKey`, "k", true);

      // bing ok, dimensions fails
      httpStub.callsFake((_method: string, url: string) => {
        if (url.includes("bing")) return Promise.resolve({ status: 200 });
        return Promise.reject(new Error("fail"));
      });

      await providerHealthChecker.runAllTests();

      const avail = providerHealthChecker.getAvailableWebProviders();
      expect(avail).to.include("bing");
      expect(avail).to.not.include("dimensions"); // academic, not web

      (Zotero.Prefs as any).clear(`${PFX}search.web.bing.apiKey`, true);
      (Zotero.Prefs as any).clear(`${PFX}apis.dimensions.apiKey`, true);
    });
  });

  // ---------------------------------------------------------------------------
  // getUnavailableWebProviders
  // ---------------------------------------------------------------------------
  describe("getUnavailableWebProviders()", () => {
    it("should exclude academic providers from web-only list", async () => {
      (Zotero.Prefs as any).set(`${PFX}apis.dimensions.apiKey`, "k", true);

      httpStub.rejects(new Error("fail"));
      await providerHealthChecker.runAllTests();

      // dimensions fails but is academic → not in web list
      expect(providerHealthChecker.getUnavailableWebProviders()).to.not.include("dimensions");
      expect(providerHealthChecker.getUnavailableProviders()).to.include("dimensions");

      (Zotero.Prefs as any).clear(`${PFX}apis.dimensions.apiKey`, true);
    });
  });

  // ---------------------------------------------------------------------------
  // getStatus — unknown provider returns "untested"
  // ---------------------------------------------------------------------------
  describe("getStatus()", () => {
    it("should return untested for unknown provider id", () => {
      expect(providerHealthChecker.getStatus("nonexistent")).to.equal("untested");
    });
  });
});
