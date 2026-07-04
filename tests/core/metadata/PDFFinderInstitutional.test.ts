import { describe, it, expect, vi } from "vitest";

vi.hoisted(() => {
  (globalThis as any).__buildVersion__ ??= "test";
});

describe("InstitutionalLoginManager (pure logic)", () => {
  it("初始状态：未登录，getCookieContextId 返回 undefined", async () => {
    const { InstitutionalLoginManager } = await import("../../../src/core/metadata/PDFFinderInstitutional");
    const m = new InstitutionalLoginManager();
    expect(m.isLoggedIn("webvpn")).toBe(false);
    expect(m.getCookieContextId()).toBeUndefined();
  });

  it("loginType 三种合法值校验", async () => {
    const { isLoginType } = await import("../../../src/core/metadata/PDFFinderInstitutional");
    expect(isLoginType("webvpn")).toBe(true);
    expect(isLoginType("carsi")).toBe(true);
    expect(isLoginType("ezproxy")).toBe(true);
    expect(isLoginType("invalid" as any)).toBe(false);
  });

  it("serializeCookies 提取关键字段 + 反序列化往返", async () => {
    const { serializeCookies, deserializeCookies } = await import("../../../src/core/metadata/PDFFinderInstitutional");
    const mockCookies = [
      { name: "session", value: "abc", host: "x.com", path: "/", expires: 0, isSecure: true, isHttpOnly: false },
      { name: "token", value: "def", host: "x.com", path: "/", expires: 1234567890, isSecure: false, isHttpOnly: true },
    ] as any;
    const json = serializeCookies(mockCookies);
    const restored = deserializeCookies(json);
    expect(restored).not.toBeNull();
    expect(restored!.length).toBe(2);
    expect(restored![0]).toMatchObject({ name: "session", value: "abc", domain: "x.com" });
  });

  it("deserializeCookies 损坏输入 → null（不抛）", async () => {
    const { deserializeCookies } = await import("../../../src/core/metadata/PDFFinderInstitutional");
    expect(deserializeCookies("not json")).toBeNull();
    expect(deserializeCookies("[]")).toEqual([]);
    expect(deserializeCookies('[{"name":1}]')).toBeNull();
  });

  it("buildLoginUrl 三类型构造正确（scansci 修正版）", async () => {
    const { buildLoginUrl } = await import("../../../src/core/metadata/PDFFinderInstitutional");
    expect(buildLoginUrl("webvpn", { school: "pku" })).toBe("https://webvpn.pku.edu.cn/");
    // EZProxy: scansci 修正 = 模板替换 {url} 占位符（非 ?url= 拼接）
    expect(buildLoginUrl("ezproxy", { url: "https://proxy.x.edu.cn/login?url={url}" })).toMatch(/url=https/);
    expect(buildLoginUrl("ezproxy", { url: "https://proxy.x.edu.cn/login?url={url}" })).toContain(encodeURIComponent("https://").replace(/%2F/g, "")); // target 编码进 URL
    // CARSI: SP-init（Task 1.5 完善出版商表），Task 1 先返回 ds.carsi.edu.cn fallback
    expect(buildLoginUrl("carsi", { idp: "pku" })).toMatch(/carsi\.edu\.cn/);
  });
});
