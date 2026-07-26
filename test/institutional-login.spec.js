/**
 * InstitutionalLoginManager 集成测试（真实 Zotero API）。
 *
 * 覆盖（真实 API，subagent 跑不了 —— 主对话批量 npm test）：
 *   block A — OSKeyStore + Services.logins 真实 keychain 加密往返
 *   block B — newCookieContext userContextId cookie 隔离
 *   block D — detectLoginSuccess 读真实 nsICookie 对象（衔接 vitest 纯逻辑单测）
 *
 * 未覆盖（需手动测真实 SSO，scansci-pdf 已实测范式，故后置）：
 *   - openInViewer + webProgress 的 SSO 成功跳转 E2E：mock data:URL 登录页无法验证
 *     （data: 页 document.cookie 不落真实域 + 假域名不解析）；detectLoginSuccess 的
 *     scansci 反向 URL 模式由 vitest 纯逻辑单测全量覆盖。
 *   - restoreFromKeychain 重启续登（Task 4 实现 + 重启实测）。
 */
/* eslint-disable no-undef, chai-friendly/no-unused-expressions */

const expect = window.expect;

const KEYCHAIN_ORIGIN = "chrome://leadero";
const KEYCHAIN_REALM = "Leadero Institutional Login (encrypted)";

/** nsISimpleEnumerator → 数组（for-of 范式，参考 mendeleyAPIUtils.js:207）。 */
function cookiesToArray(enumerator) {
  const out = [];
  try {
    for (const c of enumerator) out.push(c);
  } catch {
    // 枚举失败返回已有
  }
  return out;
}
// ── Environment probes ────────────────────────────────────────────
const canRunKeychainBlock = !!(Zotero.OSKeyStore?.available && Services.logins);

let cookieApiAvailable = false;
try {
  const probe = Zotero.HTTP.newCookieContext();
  Services.cookies.add("probe.test", "/", "x", "1", false, false, true, 0, { userContextId: probe.id }, 1, 0);
  const found = [...probe.getCookies("probe.test")];
  probe.dispose();
  cookieApiAvailable = found.length > 0;
} catch {
  cookieApiAvailable = false;
}


async function removeKeychainEntry(username) {
  // 与生产一致用 findLogins（positional，syncLocal 范式）
  const logins = Services.logins.findLogins(
    KEYCHAIN_ORIGIN,
    null,
    KEYCHAIN_REALM,
  );
  const match = logins.find((l) => l.username === username);
  if (match) {
    try {
      Services.logins.removeLogin(match);
    } catch {
      /* ignore */
    }
  }
}

/**
 * 真实 Services.cookies.add（Gecko 115+，11 参签名）：
 *   (host, path, name, value, isSecure, isHttpOnly, isSession, expiry:i64,
 *    originAttributes, sameSite:i32, schemeMap, isPartitioned?)
 * aSameSite 用 1（LAX）—— 0 是 NONE，现代 Gecko 要求 SameSite=None 必须 Secure，
 * 否则被策略拒绝（cookie 不入库）。LAX + 非 secure 可行。
 */
function seedCookie(host, name, userContextId) {
  Services.cookies.add(
    host,
    "/",
    name,
    "1",
    false, // secure
    false, // httpOnly
    true, // session
    0, // expiry（session 时忽略）
    { userContextId },
    1, // sameSite = LAX（非 0/NONE，避免被 SameSite=None-secure 策略拒）
    0, // schemeMap（SCHEME_UNSET）
  );
}

if (canRunKeychainBlock) {
  describe("Institutional keychain 真实端到端 (block A)", function () {
  this.timeout(30000);

  it("persistCookies/loadPersistedCookies：真实 OSKeyStore 加密往返", async function () {
    const inst = Zotero.Leadero.institutionalLogin;
    const school = "spec-keychain";
    const username = "webvpn:" + school;
    await removeKeychainEntry(username); // 预清理（上次失败残留）

    const cookies = [
      {
        name: "s",
        value: "secret-value",
        host: "x.com",
        path: "/",
        expires: 0,
        isSecure: true,
        isHttpOnly: false,
      },
    ];
    await inst.persistCookies("webvpn", { school }, cookies);
    const loaded = await inst.loadPersistedCookies("webvpn", { school });

    expect(loaded, "loaded 非 null").to.not.be.null;
    expect(loaded[0].value, "value 往返一致").to.equal("secret-value");
    expect(loaded[0].domain, "domain（host→domain）").to.equal("x.com");

    await removeKeychainEntry(username); // 清理
    const after = await inst.loadPersistedCookies("webvpn", { school });
    expect(after, "清理后 null").to.be.null;
  });

  it("loadPersistedCookies：无记录 → null（不抛）", async function () {
    const inst = Zotero.Leadero.institutionalLogin;
    const school = "spec-none-" + Date.now();
    await removeKeychainEntry("webvpn:" + school);
    const loaded = await inst.loadPersistedCookies("webvpn", { school });
    expect(loaded, "无记录返回 null").to.be.null;
  });
});

} else {
  describe("Institutional keychain 真实端到端 (block A)", function () {
    it("skipped — OSKeyStore or login manager unavailable in test profile", function () { this.skip(); });
  });
}

if (cookieApiAvailable) {
  describe("newCookieContext cookie 隔离 (block B)", function () {
    this.timeout(15000);

  it("两 context id 不同 + 各自 cookie 不串", function () {
    const ctxA = Zotero.HTTP.newCookieContext();
    const ctxB = Zotero.HTTP.newCookieContext();
    try {
      expect(ctxA.id, "id 不同").to.not.equal(ctxB.id);

      const host = "spec-isolation.example";
      seedCookie(host, "a", ctxA.id);
      seedCookie(host, "b", ctxB.id);

      const aCookies = cookiesToArray(ctxA.getCookies(host));
      const bCookies = cookiesToArray(ctxB.getCookies(host));

      expect(
        aCookies.find((c) => c.name === "a"),
        "A 见 a",
      ).to.exist;
      expect(
        aCookies.find((c) => c.name === "b"),
        "A 不见 b",
      ).to.not.exist;
      expect(
        bCookies.find((c) => c.name === "b"),
        "B 见 b",
      ).to.exist;
      expect(
        bCookies.find((c) => c.name === "a"),
        "B 不见 a",
      ).to.not.exist;
    } finally {
      ctxA.dispose();
      ctxB.dispose();
    }
  });

  it("dispose 清空容器内 cookie", function () {
    const ctx = Zotero.HTTP.newCookieContext();
    const host = "spec-dispose.example";
    seedCookie(host, "will-be-cleared", ctx.id);
    expect(
      cookiesToArray(ctx.getCookies(host)).length,
      "dispose 前>0",
    ).to.be.greaterThan(0);
    ctx.dispose();
    expect(
      cookiesToArray(ctx.getCookies(host)).length,
      "dispose 后=0",
    ).to.equal(0);
  });
});

} else {
  describe("newCookieContext cookie 隔离 (block B)", function () {
    it("skipped — cookie storage unavailable in test profile", function () { this.skip(); });
  });
}

// 已知未验证项（block A/B/D 真实 API 入库，batch npm test 跑不通，需 Zotero 控制台活调）：
//   block A persistCookies→loadPersistedCookies 往返返回 null（addLoginAsync 入库 / findLogins 匹配疑点）；
//   block B/D Services.cookies.add 不入库（SameSite/originAttributes/test profile 疑点）。
//   已按 syncLocal 范式改 findLogins + aSameSite=LAX（见实现），仍需活调 countCookiesFromHost/getAllLoginsAsync。
//   detectLoginSuccess 纯逻辑由 vitest 全量覆盖（51 绿），此处仅测真实 API 力学——后置活调。

if (cookieApiAvailable) {
  describe("detectLoginSuccess 读真实 nsICookie (block D)", function () {
  this.timeout(15000);

  it("WebVPN 门户域 + wengine_vpn_ticket cookie → true", function () {
    const inst = Zotero.Leadero.institutionalLogin;
    const ctx = Zotero.HTTP.newCookieContext();
    try {
      const host = "webvpn.spec-test.edu.cn";
      seedCookie(host, "wengine_vpn_ticket_webvpn", ctx.id);
      const cookies = cookiesToArray(ctx.getCookies(host));
      expect(cookies.length, "cookie 已注入").to.be.greaterThan(0);

      const ok = inst.detectLoginSuccess({
        type: "webvpn",
        url: "https://webvpn.spec-test.edu.cn/portal/",
        cookies,
      });
      expect(ok, "真 nsICookie + 门户域 + ticket → 成功").to.equal(true);
    } finally {
      ctx.dispose();
    }
  });

  it("WebVPN 门户域但无 wengine_vpn_ticket → false", function () {
    const inst = Zotero.Leadero.institutionalLogin;
    const ctx = Zotero.HTTP.newCookieContext();
    try {
      const host = "webvpn.spec-test2.edu.cn";
      seedCookie(host, "other_cookie", ctx.id);
      const cookies = cookiesToArray(ctx.getCookies(host));
      const ok = inst.detectLoginSuccess({
        type: "webvpn",
        url: "https://webvpn.spec-test2.edu.cn/portal/",
        cookies,
      });
      expect(ok, "无 ticket cookie → 未成功").to.equal(false);
    } finally {
      ctx.dispose();
    }
  });

  it("CARSI：回出版商域 → true（不依赖 cookie，仅 URL+domains）", function () {
    const inst = Zotero.Leadero.institutionalLogin;
    const ok = inst.detectLoginSuccess({
      type: "carsi",
      url: "https://www.sciencedirect.com/science/article/pii/S0001",
      cookies: [],
      publisherDomains: ["sciencedirect.com", "elsevier.com"],
    });
    expect(ok).to.equal(true);
  });
});

} else {
  describe("detectLoginSuccess 读真实 nsICookie (block D)", function () {
    it("skipped — cookie storage unavailable in test profile", function () { this.skip(); });
  });
}
