import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// __buildVersion__ is normally injected by webpack DefinePlugin at build time.
// utils/httpHeaders (transitively imported via PDFFinder → PDFFinderPublishers)
// reads it at module-load time. vi.hoisted runs before any import statement,
// so the global is defined before the static import below executes.
vi.hoisted(() => {
  (globalThis as any).__buildVersion__ =
    (globalThis as any).__buildVersion__ ?? "test";
});

import {
  PUBLISHER_PROFILES,
  findPublisherProfile,
  buildPublisherUrl,
} from "../../../src/core/metadata/PDFFinderPublishers";

beforeEach(() => {
  vi.stubGlobal("Zotero", { HTTP: { request: vi.fn() }, debug: vi.fn() });
});
afterEach(() => vi.unstubAllGlobals());

describe("PUBLISHER_PROFILES", () => {
  it("覆盖 18 家出版商", () => {
    expect(PUBLISHER_PROFILES.length).toBe(18);
  });

  it("每家都有 access 字段", () => {
    for (const p of PUBLISHER_PROFILES) {
      expect(["oa_only", "mixed", "subscription_only"]).toContain(p.access);
    }
  });
});

describe("findPublisherProfile", () => {
  it("按 DOI prefix 匹配", () => {
    expect(findPublisherProfile("10.1038/s41586-023-001").name).toBe("Nature");
    expect(findPublisherProfile("10.1109/TPAMI.2024.123").name).toBe("IEEE");
    expect(findPublisherProfile("10.1371/journal.pone.001").name).toBe("PLOS");
  });

  it("未知 prefix → null", () => {
    expect(findPublisherProfile("10.9999/unknown")).toBeNull();
  });
});

describe("buildPublisherUrl", () => {
  it("替换 {doi}", () => {
    const u = buildPublisherUrl("https://x.com/doi/pdf/{doi}", "10.1038/abc");
    expect(u).toBe("https://x.com/doi/pdf/10.1038/abc");
  });

  it("替换 {doi_quoted}（编码斜杠）", () => {
    const u = buildPublisherUrl(
      "https://x.com/pdf/{doi_quoted}.pdf",
      "10.1007/978-3-030",
    );
    expect(u).toBe("https://x.com/pdf/10.1007%2F978-3-030.pdf");
  });

  it("替换 {doi_suffix}（prefix 后部分）", () => {
    const u = buildPublisherUrl(
      "https://x.com/{doi_suffix}/pdf",
      "10.1371/journal.pone.001",
    );
    expect(u).toBe("https://x.com/journal.pone.001/pdf");
  });

  it("替换 {arnumber}", () => {
    const u = buildPublisherUrl(
      "https://x.com/stamp?arnumber={arnumber}",
      "10.1109/TPAMI.2024",
      "10622802",
    );
    expect(u).toBe("https://x.com/stamp?arnumber=10622802");
  });
});

describe("resolveArnumber", () => {
  it("从 doi.org 重定向的最终 URL 提取 arnumber", async () => {
    const { resolveArnumber } = await import(
      "../../../src/core/metadata/PDFFinderPublishers"
    );
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 302,
      finalUrl: "https://ieeexplore.ieee.org/document/10622802",
    });
    const a = await resolveArnumber("10.1109/TPAMI.2024.1234567");
    expect(a).toBe("10622802");
  });

  it("finalUrl 无 arnumber → undefined", async () => {
    const { resolveArnumber } = await import(
      "../../../src/core/metadata/PDFFinderPublishers"
    );
    (Zotero.HTTP.request as any).mockResolvedValueOnce({
      status: 200,
      finalUrl: "https://ieeexplore.ieee.org/xpl/RecentSP.jsp",
    });
    expect(await resolveArnumber("10.1109/xxx")).toBeUndefined();
  });

  it("HTTP 错误 → catch → undefined", async () => {
    const { resolveArnumber } = await import(
      "../../../src/core/metadata/PDFFinderPublishers"
    );
    (Zotero.HTTP.request as any).mockRejectedValueOnce(new Error("net"));
    expect(await resolveArnumber("10.1109/xxx")).toBeUndefined();
  });
});

describe("tryPublisherDirect", () => {
  it("oa_only 出版商匿名命中 → result", async () => {
    const { tryPublisherDirect } = await import(
      "../../../src/core/metadata/PDFFinderPublishers"
    );
    // PLOS, verifyPdfUrl HEAD → pdf
    (Zotero.HTTP.request as any).mockResolvedValue({
      status: 200,
      getResponseHeader: () => "application/pdf",
    });
    const r = await tryPublisherDirect("10.1371/journal.pone.0123456");
    expect(r?.source).toBe("PLOS");
    expect(r?.url).toContain("journals.plos.org");
  });

  it("IEEE 先解析 arnumber 再 verify（两次请求）", async () => {
    const { tryPublisherDirect } = await import(
      "../../../src/core/metadata/PDFFinderPublishers"
    );
    (Zotero.HTTP.request as any)
      .mockResolvedValueOnce({
        status: 302,
        finalUrl: "https://ieeexplore.ieee.org/document/10622802",
      }) // resolveArnumber
      .mockResolvedValueOnce({
        status: 200,
        getResponseHeader: () => "application/pdf",
      }); // verifyPdfUrl HEAD
    const r = await tryPublisherDirect("10.1109/TPAMI.2024.123");
    expect(r?.source).toBe("IEEE");
    expect(r?.url).toContain("arnumber=10622802");
  });

  it("verifyPdfUrl 全失败 → null", async () => {
    const { tryPublisherDirect } = await import(
      "../../../src/core/metadata/PDFFinderPublishers"
    );
    (Zotero.HTTP.request as any).mockResolvedValue({
      status: 200,
      getResponseHeader: () => "text/html",
    });
    expect(await tryPublisherDirect("10.1038/s41586-023-001")).toBeNull();
  });

  it("未知 prefix → null（不请求）", async () => {
    const { tryPublisherDirect } = await import(
      "../../../src/core/metadata/PDFFinderPublishers"
    );
    expect(await tryPublisherDirect("10.9999/unknown")).toBeNull();
    expect((Zotero.HTTP.request as any)).not.toHaveBeenCalled();
  });

  it("透传 userContextId（机构 cookie）", async () => {
    const { tryPublisherDirect } = await import(
      "../../../src/core/metadata/PDFFinderPublishers"
    );
    (Zotero.HTTP.request as any).mockResolvedValue({
      status: 200,
      getResponseHeader: () => "application/pdf",
    });
    await tryPublisherDirect("10.1371/journal.pone.001", { userContextId: 999 });
    // verifyPdfUrl 的 HEAD 调用应含 userContextId
    const headCall = (Zotero.HTTP.request as any).mock.calls.find(
      (c: unknown[]) => c[0] === "HEAD",
    );
    expect((headCall?.[2] as any).userContextId).toBe(999);
  });
});
