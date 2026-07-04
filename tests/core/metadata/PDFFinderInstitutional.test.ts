import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.hoisted(() => {
  (globalThis as any).__buildVersion__ ??= "test";
});

beforeEach(() => {
  vi.stubGlobal("Zotero", {
    HTTP: { request: vi.fn() },
    OSKeyStore: {
      available: true,
      encrypt: vi.fn(async (s: string) => "oskv1:enc_" + s),
      decrypt: vi.fn(async (s: string) =>
        s.startsWith("oskv1:") ? s.slice("oskv1:".length).replace(/^enc_/, "") : s,
      ),
      isEncrypted: (s: string) => typeof s === "string" && s.startsWith("oskv1:"),
      alertSaveFailed: vi.fn(),
    },
    debug: vi.fn(),
  });
  vi.stubGlobal("Services", {
    logins: {
      addLoginAsync: vi.fn(async () => {}),
      findLogins: vi.fn(() => []),
      modifyLogin: vi.fn(),
      removeLogin: vi.fn(),
    },
  });
  vi.stubGlobal("Components", {
    // 真实 Components.Constructor 返回 nsILoginInfo 构造器；mock 必须支持 `new`。
    // vitest 的 vi.fn(arrowFn) 无 [[Construct]]，所以用普通 function 声明。
    Constructor: vi.fn(function (_cid: string, _iface: unknown, _init: string) {
      function LoginInfo(this: any, origin: string, _form: unknown, realm: string, username: string, password: string) {
        this.origin = origin;
        this.httpRealm = realm;
        this.username = username;
        this.password = password;
      }
      return LoginInfo as any;
    }),
    interfaces: { nsILoginInfo: {} },
  });
});
afterEach(() => vi.unstubAllGlobals());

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
      { name: "session", value: "abc", host: "x.com", path: "/", expires: 0, isSecure: true, isHttpOnly: false, isSession: true },
      { name: "token", value: "def", host: "x.com", path: "/", expires: 1234567890, isSecure: false, isHttpOnly: true, isSession: false },
    ] as any;
    const json = serializeCookies(mockCookies);
    const restored = deserializeCookies(json);
    expect(restored).not.toBeNull();
    expect(restored!.length).toBe(2);
    expect(restored![0]).toMatchObject({ name: "session", value: "abc", domain: "x.com", isSession: true });
    expect(restored![1]).toMatchObject({ name: "token", isSession: false });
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

describe("persistCookies / loadPersistedCookies", () => {
  it("encrypt + 存 nsILoginInfo（origin/realm/username 正确）", async () => {
    const { persistCookies, KEYCHAIN_ORIGIN, KEYCHAIN_REALM } = await import("../../../src/core/metadata/PDFFinderInstitutional");
    await persistCookies("webvpn", { school: "pku" }, [
      { name: "s", value: "v", host: "x.com", path: "/", expires: 0, isSecure: true, isHttpOnly: false } as any,
    ]);
    expect(Zotero.OSKeyStore.encrypt).toHaveBeenCalled();
    const addCall = (Services.logins.addLoginAsync as any).mock.calls[0][0];
    expect(addCall.origin).toBe(KEYCHAIN_ORIGIN);
    expect(addCall.httpRealm).toBe(KEYCHAIN_REALM);
    expect(addCall.username).toBe("webvpn:pku");
    expect(addCall.password.startsWith("oskv1:")).toBe(true);
  });

  it("loadPersistedCookies：decrypt + 解析回 cookie 数组", async () => {
    const { persistCookies, loadPersistedCookies } = await import("../../../src/core/metadata/PDFFinderInstitutional");
    await persistCookies("webvpn", { school: "pku" }, [
      { name: "s", value: "v", host: "x.com", path: "/", expires: 0, isSecure: true, isHttpOnly: false } as any,
    ]);
    const stored = (Services.logins.addLoginAsync as any).mock.calls[0][0];
    (Services.logins.findLogins as any).mockReturnValueOnce([stored]);
    const loaded = await loadPersistedCookies("webvpn", { school: "pku" });
    expect(loaded).not.toBeNull();
    expect(loaded![0]).toMatchObject({ name: "s", value: "v", domain: "x.com" });
  });

  it("loadPersistedCookies：无记录 → null", async () => {
    const { loadPersistedCookies } = await import("../../../src/core/metadata/PDFFinderInstitutional");
    (Services.logins.findLogins as any).mockReturnValueOnce([]);
    expect(await loadPersistedCookies("webvpn", { school: "pku" })).toBeNull();
  });

  it("decrypt 失败（keychain 锁）→ null（不抛）", async () => {
    const { loadPersistedCookies } = await import("../../../src/core/metadata/PDFFinderInstitutional");
    (Zotero.OSKeyStore.decrypt as any).mockRejectedValueOnce(new Error("locked"));
    (Services.logins.findLogins as any).mockReturnValueOnce([
      { origin: "", httpRealm: "", username: "webvpn:pku", password: "oskv1:xxx" },
    ]);
    expect(await loadPersistedCookies("webvpn", { school: "pku" })).toBeNull();
  });
});

/**
 * detectLoginSuccess：scansci-pdf per-type 反向 URL 检测（纯逻辑）。
 * 每类有自己的检测逻辑（非全局闸门），逐类型移植 scansci _detect：
 *   - WebVPN（auth.py:240-253）：host 含 webvpn + wengine_vpn_ticket* cookie
 *   - CARSI（browser_login.py:372-379）：on_publisher and not on_login
 *   - EZProxy（browser_login.py:403-408）：离开 libproxy + login
 */
describe("detectLoginSuccess（scansci per-type 反向 URL 检测）", () => {
  const t = { detectLoginSuccess: null as any };
  beforeEach(async () => {
    const mod = await import("../../../src/core/metadata/PDFFinderInstitutional");
    t.detectLoginSuccess = mod.detectLoginSuccess;
  });

  it("WebVPN：host 不含 webvpn（重定向到 IdP 中）→ false", () => {
    // 即便 webvpn 域的 ticket cookie 已就位，当前页不在 webvpn 域 = 未回到门户
    expect(
      t.detectLoginSuccess({
        type: "webvpn",
        url: "https://idp.pku.edu.cn/idp/profile/SAML2/Redirect/SSO",
        cookies: [{ name: "wengine_vpn_ticket_webvpn" }],
      }),
    ).toBe(false);
  });

  it("CARSI：URL 含 login（institutional-login 跳转中）→ false", () => {
    // 在出版商域，但 URL 仍带 login/institutional = SP-init 流程未完成
    expect(
      t.detectLoginSuccess({
        type: "carsi",
        url: "https://www.sciencedirect.com/user/institution/login",
        cookies: [],
        publisherDomains: ["sciencedirect.com", "elsevier.com"],
      }),
    ).toBe(false);
  });

  it("CARSI：仍在 IdP（不在出版商域）→ false", () => {
    expect(
      t.detectLoginSuccess({
        type: "carsi",
        url: "https://idp.pku.edu.cn/idp/profile/SAML2/Redirect/SSO",
        cookies: [],
        publisherDomains: ["sciencedirect.com"],
      }),
    ).toBe(false);
  });

  it("WebVPN：回门户域 + wengine_vpn_ticket cookie → true", () => {
    expect(
      t.detectLoginSuccess({
        type: "webvpn",
        url: "https://webvpn.pku.edu.cn/portal/",
        cookies: [{ name: "wengine_vpn_ticket_webvpn" }, { name: "other" }],
      }),
    ).toBe(true);
  });

  it("WebVPN：otrust 门户路径也算成功", () => {
    expect(
      t.detectLoginSuccess({
        type: "webvpn",
        url: "https://webvpn.x.edu.cn/otrust/",
        cookies: [{ name: "wengine_vpn_ticket" }],
      }),
    ).toBe(true);
  });

  it("WebVPN：在门户域但缺 wengine_vpn_ticket → false", () => {
    expect(
      t.detectLoginSuccess({
        type: "webvpn",
        url: "https://webvpn.pku.edu.cn/portal/",
        cookies: [{ name: "session" }],
      }),
    ).toBe(false);
  });

  it("CARSI：回到出版商域 → true（SP-init 成功）", () => {
    expect(
      t.detectLoginSuccess({
        type: "carsi",
        url: "https://www.sciencedirect.com/science/article/pii/S0001",
        cookies: [],
        publisherDomains: ["sciencedirect.com", "elsevier.com"],
      }),
    ).toBe(true);
  });

  it("CARSI：未给 publisherDomains 且不在出版商域 → false", () => {
    expect(
      t.detectLoginSuccess({
        type: "carsi",
        url: "https://www.example.com/",
        cookies: [],
      }),
    ).toBe(false);
  });

  it("EZProxy：离开 libproxy/login → true（反向）", () => {
    expect(
      t.detectLoginSuccess({
        type: "ezproxy",
        url: "https://www.sciencedirect.com/science/article/pii/X",
        cookies: [],
      }),
    ).toBe(true);
  });

  it("EZProxy：仍在 libproxy 代理页 → false", () => {
    expect(
      t.detectLoginSuccess({
        type: "ezproxy",
        url: "https://libproxy.x.edu.cn/login?url=https://sciencedirect.com",
        cookies: [],
      }),
    ).toBe(false);
  });

  it("防御：about:blank / 非 http(s) URL → false（避免初始空文档误判）", () => {
    for (const type of ["webvpn", "carsi", "ezproxy"] as const) {
      expect(
        t.detectLoginSuccess({
          type,
          url: "about:blank",
          cookies: [{ name: "wengine_vpn_ticket" }],
          publisherDomains: type === "carsi" ? ["sciencedirect.com"] : undefined,
        }),
      ).toBe(false);
    }
  });
});
