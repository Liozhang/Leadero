import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

vi.mock("../../../src/utils/prefs", () => ({
  getPrefDynamic: (key: string) =>
    key === "apis.core.apiKey" ? "fake-key" : "",
}));

beforeEach(() => {
  // __buildVersion__ is normally injected by webpack at build time.
  // utils/httpHeaders reads it at module-load time; stub before any import.
  (globalThis as any).__buildVersion__ =
    (globalThis as any).__buildVersion__ ?? "test";
  vi.stubGlobal("Zotero", {
    HTTP: { request: vi.fn() },
    debug: vi.fn(),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("queryEuropePMC", () => {
  it("命中 pdfURL → 返回 result", async () => {
    const { queryEuropePMC } = await import(
      "../../../src/core/metadata/PDFFinderAdditionalSources"
    );
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      responseText: JSON.stringify({
        resultList: { result: [{ pmid: "123", pdfURL: "https://x.com/a.pdf" }] },
      }),
    });
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      getResponseHeader: () => "application/pdf",
    });
    const r = await queryEuropePMC("10.1000/xyz");
    expect(r).toEqual({ url: "https://x.com/a.pdf", source: "Europe PMC" });
  });

  it("无结果 → null", async () => {
    const { queryEuropePMC } = await import(
      "../../../src/core/metadata/PDFFinderAdditionalSources"
    );
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      responseText: JSON.stringify({ resultList: { result: [] } }),
    });
    expect(await queryEuropePMC("10.1000/xyz")).toBeNull();
  });

  it("verifyPdfUrl 失败 → null", async () => {
    const { queryEuropePMC } = await import(
      "../../../src/core/metadata/PDFFinderAdditionalSources"
    );
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      responseText: JSON.stringify({
        resultList: { result: [{ pdfURL: "https://x.com/a.pdf" }] },
      }),
    });
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      getResponseHeader: () => "text/html",
    });
    // verifyPdfUrl fall-through → GET magic number check; mock GET 也 text/html → 失败
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      getResponseHeader: () => "text/html",
    });
    expect(await queryEuropePMC("10.1000/xyz")).toBeNull();
  });

  it("HTTP 错误 → catch → null", async () => {
    const { queryEuropePMC } = await import(
      "../../../src/core/metadata/PDFFinderAdditionalSources"
    );
    (Zotero.HTTP.request as any).mockRejectedValueOnce(new Error("net"));
    expect(await queryEuropePMC("10.1000/xyz")).toBeNull();
  });
});

describe("queryCore", () => {
  it("命中 downloadUrl → result（prefs mock 提供 fake-key）", async () => {
    const { queryCore } = await import(
      "../../../src/core/metadata/PDFFinderAdditionalSources"
    );
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      responseText: JSON.stringify([{ downloadUrl: "https://x.com/a.pdf" }]),
    });
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      getResponseHeader: () => "application/pdf",
    });
    const r = await queryCore("10.1000/xyz");
    expect(r).toEqual({ url: "https://x.com/a.pdf", source: "CORE" });
  });

  it("HTTP 错误 → catch → null", async () => {
    const { queryCore } = await import(
      "../../../src/core/metadata/PDFFinderAdditionalSources"
    );
    (Zotero.HTTP.request as any).mockRejectedValueOnce(new Error("net"));
    expect(await queryCore("10.1000/xyz")).toBeNull();
  });
});
