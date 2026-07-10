import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

beforeEach(() => {
  // __buildVersion__ is normally injected by webpack at build time
  (globalThis as any).__buildVersion__ =
    (globalThis as any).__buildVersion__ ?? "test";
  vi.stubGlobal("Zotero", {
    HTTP: { request: vi.fn() },
    debug: vi.fn(),
  });
});
afterEach(() => vi.unstubAllGlobals());

function setRequest(responses: Array<{
  status: number;
  contentType?: string;
  body?: string | ArrayBuffer;
}>) {
  const queue = [...responses];
  (Zotero.HTTP.request as any).mockImplementation(async () => {
    const r = queue.shift();
    if (!r) throw new Error("no more mocked responses");
    return {
      status: r.status,
      responseText: typeof r.body === "string" ? r.body : undefined,
      response: r.body instanceof ArrayBuffer ? r.body : undefined,
      getResponseHeader: (h: string) =>
        h.toLowerCase() === "content-type" ? r.contentType ?? "" : "",
    };
  });
}

describe("verifyPdfUrl", () => {
  it("HEAD application/pdf → true", async () => {
    const { verifyPdfUrl } = await import("../../../src/core/metadata/PDFFinder");
    setRequest([{ status: 200, contentType: "application/pdf" }]);
    expect(await verifyPdfUrl("https://x.com/a.pdf")).toBe(true);
  });

  it("GET %PDF- 魔数 → true（HEAD 非 pdf 时回退 GET）", async () => {
    const { verifyPdfUrl } = await import("../../../src/core/metadata/PDFFinder");
    const pdf = new ArrayBuffer(5);
    new Uint8Array(pdf).set([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
    setRequest([
      { status: 200, contentType: "application/octet-stream" }, // HEAD
      { status: 200, contentType: "application/pdf", body: pdf }, // GET
    ]);
    expect(await verifyPdfUrl("https://x.com/a.pdf")).toBe(true);
  });

  it("非 PDF（HTML 登录页）→ false", async () => {
    const { verifyPdfUrl } = await import("../../../src/core/metadata/PDFFinder");
    setRequest([
      { status: 200, contentType: "text/html" }, // HEAD
      { status: 200, contentType: "text/html", body: "<html>login</html>" }, // GET
    ]);
    expect(await verifyPdfUrl("https://x.com/a.pdf")).toBe(false);
  });

  it("透传 userContextId 到 HTTP.request options", async () => {
    const { verifyPdfUrl } = await import("../../../src/core/metadata/PDFFinder");
    setRequest([{ status: 200, contentType: "application/pdf" }]);
    await verifyPdfUrl("https://x.com/a.pdf", 12345);
    const args = (Zotero.HTTP.request as any).mock.calls[0];
    expect(args[0]).toBe("HEAD");
    expect(args[1]).toBe("https://x.com/a.pdf");
    expect(args[2].userContextId).toBe(12345);
  });

  it("userContextId 为 undefined 时不设置该字段", async () => {
    const { verifyPdfUrl } = await import("../../../src/core/metadata/PDFFinder");
    setRequest([{ status: 200, contentType: "application/pdf" }]);
    await verifyPdfUrl("https://x.com/a.pdf");
    const args = (Zotero.HTTP.request as any).mock.calls[0];
    expect(args[2].userContextId).toBeUndefined();
  });
});
