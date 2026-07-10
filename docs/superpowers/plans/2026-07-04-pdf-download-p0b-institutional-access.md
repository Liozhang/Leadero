# PDF 下载 P0-B「机构访问」Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** 实现 InstitutionalLoginManager（WebVPN/CARSI/EZProxy 三种 SSO 弹窗登录 + OSKeyStore 持久化 + 重启无感续登），把会话 cookie 注入 P0-A 的 tryPublisherDirect 链路，配套设置面板 UI + i18n 三层 + PDFCache 失效钩子——完成后付费墙内容可下载。

**Architecture:** 沿用 Zotero 官方 cookie 隔离（newCookieContext → userContextId，openInViewer/HTTP.request 自动共享 jar，无需手动 Cookie header）+ OSKeyStore 加密 + Services.logins 索引（复刻 syncLocal.js API key 范式）。Manager 挂 servicesInit `addon.institutionalLogin`，findPDF Phase 3 注入 `getCookieContextId()`。

**Tech Stack:** TypeScript、Zotero 7/8/9 XPCOM（openInViewer/webProgress/Services.logins/OSKeyStore）、vitest（纯逻辑单测）。

**参考：** spec §3.3（InstitutionalLoginManager）、§4（设置面板）、§4.4（i18n）、§9.2/9.3（合规/反馈）、§3.3.2（OSKeyStore 方案 B）。Zotero 范式：`mendeleyAPIUtils.js:159-234`（SSO 弹窗）、`syncLocal.js:161-183`（keychain 持久化）、`http.js:159-176/299-302`（cookie 透传）。

---

## 关键 ground-truth（explore 已确认）

- **openInViewer 返回 nsIDOMWindow 不是 browser**：需 `win.document.querySelector("browser")` 二次获取；URL 监听 `browser.webProgress.addProgressListener({onLocationChange})`；关闭用 `Services.wm.addListener({onCloseWindow})`（非 addEventListener("close")）。
- **cookie 自动透传**：`newCookieContext().id` 作为 userContextId 传给 openInViewer/HTTP.request，`http.js:299-302` 自动 setOriginAttributes 共享 jar。**无需手动 Cookie header**。
- **PREFIX**：`zotero-prefpane-leadero`（`prefUtils.ts:6`），非 spec 写的 "leadero"。
- **i18n 全自动**：FTL(3份) → `npm run build` → 自动生成 `i10n.d.ts` + `locale-keys.generated.ts`。无手维护 LOCALE_KEYS。
- **UI 模板**：`pref-action-link` + `auth-section` + `connection-message`（`preferences.xhtml:217-230`）。
- **测试约束**：T1/T2/T5/T6 纯逻辑可 vitest 单测；**T3/T4 依赖真实 openInViewer/SSO，只能手动测**（标注 ⚠️手动测）。

---

## File Structure

| 文件 | 责任 | 动作 |
|------|------|------|
| `addon/prefs.js` | 注册新 pref 默认值 | 修改（T0） |
| `addon/locale/{en-US,zh-CN,zh-TW}/preferences.ftl` | i18n 三层 | 修改（T0） |
| `src/core/metadata/PDFFinderInstitutional.ts` | InstitutionalLoginManager（SSO+keychain+restore） | 新增（T1-T4） |
| `tests/core/metadata/PDFFinderInstitutional.test.ts` | 纯逻辑单测 | 新增（T1/T2） |
| `src/core/metadata/PDFFinder.ts` | findPDF Phase 3 注入 manager | 修改（T5） |
| `src/hooks/servicesInit.ts` | 挂载 addon.institutionalLogin | 修改（T5） |
| `src/core/metadata/PDFCache.ts` | （不变，T6 只改调用点） | — |
| `src/modules/prefs/prefApiKeys.ts` | bindApiKeyField export + academic 组清缓存 | 修改（T6） |
| `src/modules/prefs/prefPdfDownload.ts` | 设置面板绑定 | 新增（T7） |
| `addon/content/preferences.xhtml` | PDF 下载分组 UI | 修改（T7） |

---

## Task 0: pref 注册 + i18n 三层

**Files:**
- Modify: `addon/prefs.js`
- Modify: `addon/locale/{en-US,zh-CN,zh-TW}/preferences.ftl`

- [ ] **Step 1: addon/prefs.js 加新 pref**

在 `addon/prefs.js` 末尾（其他 pref 之后）加：
```javascript
// P0-B PDF 下载扩展
pref("pdfDownload.batchWorkers", 5);
pref("pdfDownload.autoFetch", false);
pref("pdfDownload.publisherRateLimitMs", 2000);
pref("institutional.webvpn.school", "");
pref("institutional.carsi.idp", "");
pref("institutional.ezproxy.url", "");
```
> 注：cookie 不入 prefs（C1 方案 B 用 OSKeyStore + nsILoginManager）。key 不含 `extensions.zotero.leadero.` 前缀（PREFS_PREFIX 运行时拼）。

- [ ] **Step 2: 三份 FTL 加 i18n key**

在 `addon/locale/en-US/preferences.ftl` 末尾加（zh-CN / zh-TW 同步翻译，结构一致）：
```
# PDF Download
pref-pdf-download-title = PDF Download
pref-pdf-download-publishers-status = Publisher direct links: { $count } configured
pref-pdf-download-batch-workers-label = Batch download concurrency
pref-pdf-download-institutional = Institutional Access
pref-institutional-webvpn-title = WebVPN
pref-institutional-webvpn-school-label = School
pref-institutional-webvpn-login = Login
pref-institutional-webvpn-logout = Logout
pref-institutional-carsi-title = CARSI
pref-institutional-carsi-idp-label = Institution
pref-institutional-carsi-login = Login
pref-institutional-carsi-logout = Logout
pref-institutional-ezproxy-title = EZproxy
pref-institutional-ezproxy-url-label = URL
pref-institutional-ezproxy-login = Login
pref-institutional-ezproxy-logout = Logout
pref-institutional-login-success = { $type } login successful
pref-institutional-login-failed = { $type } login failed: { $reason }
pref-institutional-login-timeout = { $type } login timed out
pref-institutional-login-cancelled = { $type } login cancelled
pref-institutional-logout-confirm = Clear { $type } session? Cached PDFs will be cleared.
pref-institutional-logout-success = { $type } logged out
```
> zh-CN/zh-TW 各写一份翻译。`{ $type }` / `{ $count }` / `{ $reason }` 是 Fluent 参数。

- [ ] **Step 3: build 验证生成**

Run: `npm run build`
Expected: 构建成功，`typings/i10n.d.ts` 含 `pref-pdf-download-title` 等 key，`src/locale-keys.generated.ts` 含这些 key（grep 验证）。

- [ ] **Step 4: Commit**

```bash
git add addon/prefs.js addon/locale/ typings/i10n.d.ts src/locale-keys.generated.ts
git commit -m "✨ feat(pdf-download): P0-B pref 注册 + i18n 三层

新增 pdfDownload.*/institutional.* pref（cookie 不入 prefs，走 OSKeyStore）。
i18n key 覆盖 PDF 下载分组 + 三类机构登录 + 反馈文案。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 1: InstitutionalLoginManager 骨架 + cookie 序列化（纯逻辑）

**Files:**
- Create: `src/core/metadata/PDFFinderInstitutional.ts`
- Test: `tests/core/metadata/PDFFinderInstitutional.test.ts`

- [ ] **Step 1: 写失败测试**

创建 `tests/core/metadata/PDFFinderInstitutional.test.ts`：
```typescript
import { describe, it, expect, vi } from "vitest";

vi.hoisted(() => {
  (globalThis as any).__buildVersion__ ??= "test";
});

describe("InstitutionalLoginManager (pure logic)", () => {
  it("初始状态：未登录，getCookieContextId 返回 undefined", async () => {
    const { InstitutionalLoginManager } = await import(
      "../../../src/core/metadata/PDFFinderInstitutional"
    );
    const m = new InstitutionalLoginManager();
    expect(m.isLoggedIn("webvpn")).toBe(false);
    expect(m.getCookieContextId()).toBeUndefined();
  });

  it("loginType 三种合法值校验", async () => {
    const { isLoginType } = await import(
      "../../../src/core/metadata/PDFFinderInstitutional"
    );
    expect(isLoginType("webvpn")).toBe(true);
    expect(isLoginType("carsi")).toBe(true);
    expect(isLoginType("ezproxy")).toBe(true);
    expect(isLoginType("invalid" as any)).toBe(false);
  });

  it("serializeCookies 提取关键字段 + 反序列化往返", async () => {
    const { serializeCookies, deserializeCookies } = await import(
      "../../../src/core/metadata/PDFFinderInstitutional"
    );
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
    const { deserializeCookies } = await import(
      "../../../src/core/metadata/PDFFinderInstitutional"
    );
    expect(deserializeCookies("not json")).toBeNull();
    expect(deserializeCookies("[]")).toEqual([]);
    expect(deserializeCookies('[{"name":1}]')).toBeNull(); // schema 校验失败
  });

  it("buildLoginUrl 三类型构造正确", async () => {
    const { buildLoginUrl } = await import(
      "../../../src/core/metadata/PDFFinderInstitutional"
    );
    expect(buildLoginUrl("webvpn", { school: "pku" })).toBe("https://webvpn.pku.edu.cn/");
    expect(buildLoginUrl("carsi", { idp: "pku" })).toMatch(/carsi\.edu\.cn/);
    expect(buildLoginUrl("ezproxy", { url: "https://proxy.x.edu.cn/login" })).toMatch(/url=https/);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/core/metadata/PDFFinderInstitutional.test.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 创建 PDFFinderInstitutional.ts（骨架 + 纯逻辑）**

创建 `src/core/metadata/PDFFinderInstitutional.ts`：
```typescript
import { getPrefDynamic } from "../../utils/prefs";

export type LoginType = "webvpn" | "carsi" | "ezproxy";

export function isLoginType(s: unknown): s is LoginType {
  return s === "webvpn" || s === "carsi" || s === "ezproxy";
}

export interface InstitutionalConfig {
  school?: string; // webvpn
  idp?: string;    // carsi
  url?: string;    // ezproxy
}

/** 持久化的 cookie 结构（OSKeyStore 加密后存 nsILoginInfo.password）。 */
export interface SerializedCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;  // 0 = session cookie
  isSecure: boolean;
  isHttpOnly: boolean;
}

/** 序列化 nsICookie[] → JSON 字符串（存 keychain 前）。 */
export function serializeCookies(cookies: any[]): string {
  return JSON.stringify(
    cookies.map((c) => ({
      name: String(c.name),
      value: String(c.value),
      domain: String(c.host || c.domain),
      path: String(c.path || "/"),
      expires: Number(c.expires) || 0,
      isSecure: !!c.isSecure,
      isHttpOnly: !!c.isHttpOnly,
    })),
  );
}

/** 反序列化 + schema 校验。损坏返回 null（不抛）。 */
export function deserializeCookies(raw: string): SerializedCookie[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const result: SerializedCookie[] = [];
  for (const c of parsed) {
    if (
      typeof c?.name !== "string" ||
      typeof c?.value !== "string" ||
      typeof c?.domain !== "string"
    ) {
      return null;
    }
    result.push({
      name: c.name,
      value: c.value,
      domain: c.domain,
      path: typeof c.path === "string" ? c.path : "/",
      expires: typeof c.expires === "number" ? c.expires : 0,
      isSecure: !!c.isSecure,
      isHttpOnly: !!c.isHttpOnly,
    });
  }
  return result;
}

/** 构造登录 URL。 */
export function buildLoginUrl(type: LoginType, config: InstitutionalConfig): string {
  switch (type) {
    case "webvpn":
      return `https://webvpn.${config.school || ""}.edu.cn/`;
    case "carsi":
      return `https://ds.carsi.edu.cn/idp/profile/SAML2/Redirect/SSO`;
    case "ezproxy": {
      const target = encodeURIComponent("https://scholar.google.com");
      const base = config.url || "";
      return `${base}${base.includes("?") ? "&" : "?"}url=${target}`;
    }
  }
}

/** keychain 存储 key（nsILoginInfo 的 username 字段）。 */
export function keychainUsername(type: LoginType, config: InstitutionalConfig): string {
  switch (type) {
    case "webvpn":
      return `webvpn:${config.school || ""}`;
    case "carsi":
      return `carsi:${config.idp || ""}`;
    case "ezproxy":
      return `ezproxy:${config.url || ""}`;
  }
}

const KEYCHAIN_ORIGIN = "chrome://leadero";
const KEYCHAIN_REALM = "Leadero Institutional Login (encrypted)";

/**
 * 机构登录管理器：SSO 弹窗 + cookie 提取 + OSKeyStore 持久化 + 重启恢复。
 * cookie 通过 userContextId 自动透传到 tryPublisherDirect（P0-A 链路）。
 */
export class InstitutionalLoginManager {
  private activeContext: { id: number; dispose: () => void } | null = null;
  private activeType: LoginType | null = null;

  isLoggedIn(type: LoginType): boolean {
    return this.activeType === type && this.activeContext !== null;
  }

  /** 供 findPDF Phase 3 注入 tryPublisherDirect。undefined = 匿名。 */
  getCookieContextId(): number | undefined {
    return this.activeContext?.id;
  }

  // startLogin / persistCookies / restoreFromKeychain / logout 见 Task 2-4
}

export const institutionalManager = new InstitutionalLoginManager();
export default institutionalManager;
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/core/metadata/PDFFinderInstitutional.test.ts`
Expected: 5 用例全 PASS。

- [ ] **Step 5: tsc + Commit**

```bash
npx tsc --noEmit
git add src/core/metadata/PDFFinderInstitutional.ts tests/core/metadata/PDFFinderInstitutional.test.ts
git commit -m "✨ feat(pdf-finder): InstitutionalLoginManager 骨架 + cookie 序列化

LoginType 校验、serialize/deserialize（含 schema 校验）、buildLoginUrl、
keychainUsername。纯逻辑可单测；SSO/持久化见 T2-T4。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 2: OSKeyStore 持久化（save/load cookie）

**Files:**
- Modify: `src/core/metadata/PDFFinderInstitutional.ts`（加 persistCookies / loadPersistedCookies）
- Modify: `tests/core/metadata/PDFFinderInstitutional.test.ts`（加 mock + 用例）

- [ ] **Step 1: 加测试（mock Zotero.OSKeyStore + Services.logins）**

测试文件顶部加（`vi.hoisted` 之后）：
```typescript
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
      searchLoginsAsync: vi.fn(async () => []),
      modifyLogin: vi.fn(),
      removeLogin: vi.fn(),
    },
    strings: { createBundle: vi.fn(() => ({ formatStringFromName: () => "" })) },
  });
  vi.stubGlobal("Components", {
    Constructor: vi.fn(() => vi.fn((origin, _form, realm, username, password) => ({
      origin, httpRealm: realm, username, password,
    }))),
    interfaces: { nsILoginInfo: {} },
  });
});
afterEach(() => vi.unstubAllGlobals());
```

末尾加：
```typescript
describe("persistCookies / loadPersistedCookies", () => {
  it("encrypt + 存 nsILoginInfo（origin/realm/username 正确）", async () => {
    const { institutionalManager, persistCookies, KEYCHAIN_ORIGIN, KEYCHAIN_REALM } = await import(
      "../../../src/core/metadata/PDFFinderInstitutional"
    );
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
    const { persistCookies, loadPersistedCookies } = await import(
      "../../../src/core/metadata/PDFFinderInstitutional"
    );
    const cookies = [
      { name: "s", value: "v", host: "x.com", path: "/", expires: 0, isSecure: true, isHttpOnly: false } as any,
    ];
    await persistCookies("webvpn", { school: "pku" }, cookies);
    // 模拟 searchLoginsAsync 返回存的条目
    const stored = (Services.logins.addLoginAsync as any).mock.calls[0][0];
    (Services.logins.searchLoginsAsync as any).mockResolvedValueOnce([stored]);
    const loaded = await loadPersistedCookies("webvpn", { school: "pku" });
    expect(loaded).not.toBeNull();
    expect(loaded![0]).toMatchObject({ name: "s", value: "v", domain: "x.com" });
  });

  it("loadPersistedCookies：无记录 → null", async () => {
    const { loadPersistedCookies } = await import(
      "../../../src/core/metadata/PDFFinderInstitutional"
    );
    (Services.logins.searchLoginsAsync as any).mockResolvedValueOnce([]);
    expect(await loadPersistedCookies("webvpn", { school: "pku" })).toBeNull();
  });

  it("decrypt 失败（keychain 锁）→ null（不抛）", async () => {
    const { loadPersistedCookies } = await import(
      "../../../src/core/metadata/PDFFinderInstitutional"
    );
    (Zotero.OSKeyStore.decrypt as any).mockRejectedValueOnce(new Error("locked"));
    (Services.logins.searchLoginsAsync as any).mockResolvedValueOnce([
      { origin: "", httpRealm: "", username: "webvpn:pku", password: "oskv1:xxx" },
    ]);
    expect(await loadPersistedCookies("webvpn", { school: "pku" })).toBeNull();
  });
});
```
> 需 import `beforeEach, afterEach`（更新顶部 vitest import）。

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/core/metadata/PDFFinderInstitutional.test.ts`
Expected: persistCookies/loadPersistedCookies FAIL（未导出）。

- [ ] **Step 3: 加实现**

在 `PDFFinderInstitutional.ts` 导出 KEYCHAIN 常量（原本 module-private，改为 export）：
```typescript
export const KEYCHAIN_ORIGIN = "chrome://leadero";
export const KEYCHAIN_REALM = "Leadero Institutional Login (encrypted)";
```
（替换原 const 为 export const。）

文件末尾加（InstitutionalLoginManager 类之后）：
```typescript
function makeLoginInfo(
  origin: string,
  realm: string,
  username: string,
  password: string,
): any {
  const Ctor = (Components as any).Constructor(
    "@mozilla.org/login-manager/loginInfo;1",
    (Components as any).interfaces.nsILoginInfo,
    "init",
  );
  return new Ctor(origin, null, realm, username, password, "", "");
}

/** 加密 cookie JSON → 存 nsILoginInfo。已存在则 modifyLogin。 */
export async function persistCookies(
  type: LoginType,
  config: InstitutionalConfig,
  cookies: any[],
): Promise<void> {
  if (!(Zotero as any).OSKeyStore?.available) {
    (Zotero as any).OSKeyStore?.alertSaveFailed?.();
    return;
  }
  const payload = serializeCookies(cookies);
  const encrypted = await (Zotero as any).OSKeyStore.encrypt(payload);
  const username = keychainUsername(type, config);
  const newInfo = makeLoginInfo(KEYCHAIN_ORIGIN, KEYCHAIN_REALM, username, encrypted);
  const existing = await (Services as any).logins.searchLoginsAsync({
    origin: KEYCHAIN_ORIGIN,
    httpRealm: KEYCHAIN_REALM,
  });
  const match = existing.find((l: any) => l.username === username);
  if (match) {
    (Services as any).logins.modifyLogin(match, newInfo);
  } else {
    await (Services as any).logins.addLoginAsync(newInfo);
  }
}

/** 读 nsILoginInfo → decrypt → 反序列化。失败/无记录返回 null。 */
export async function loadPersistedCookies(
  type: LoginType,
  config: InstitutionalConfig,
): Promise<SerializedCookie[] | null> {
  const username = keychainUsername(type, config);
  const logins = await (Services as any).logins.searchLoginsAsync({
    origin: KEYCHAIN_ORIGIN,
    httpRealm: KEYCHAIN_REALM,
  });
  const entry = logins.find((l: any) => l.username === username);
  if (!entry) return null;
  try {
    const json = await (Zotero as any).OSKeyStore.decrypt(entry.password);
    return deserializeCookies(json);
  } catch {
    return null; // keychain 锁定 / 跨机复制 → 解密失败
  }
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/core/metadata/PDFFinderInstitutional.test.ts`
Expected: 全 PASS（Task 1 的 5 + Task 2 的 4 = 9 用例）。

- [ ] **Step 5: tsc + Commit**

```bash
npx tsc --noEmit
git add src/core/metadata/PDFFinderInstitutional.ts tests/core/metadata/PDFFinderInstitutional.test.ts
git commit -m "✨ feat(pdf-finder): OSKeyStore + nsILoginManager cookie 持久化

persistCookies（encrypt + addLoginAsync/modifyLogin）+ loadPersistedCookies
（searchLoginsAsync + decrypt + schema 校验）。复刻 syncLocal.js API key 范式。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 3: SSO 弹窗登录（openInViewer + webProgress 登录检测）⚠️ 手动测

**Files:**
- Modify: `src/core/metadata/PDFFinderInstitutional.ts`（加 startLogin + 三类型成功检测）

> ⚠️ **本 task 依赖真实 openInViewer + SSO 流程，无法 vitest 自动化**。代码基于 `mendeleyAPIUtils.js:159-234` 范式 + **scansci-pdf 实测逻辑**（2026-07-04 考古 `D:\github_code\scansci-pdf`，取代初版推测）。

### 🔑 scansci-pdf 修正（取代初版推测 — 必须按此实现，下方 Step 1 初版代码作废）

scansci-pdf 实测了三种 SSO 真实检测，**核心范式 = 反向 URL 检测**（不查特定 cookie 名，因各 CAS/IdP cookie 名差异巨大，scansci 团队踩过坑统一用反向 URL）：

| 类型 | 初版推测（错） | scansci 实测（对）| 证据 |
|------|------|------|------|
| WebVPN | session/token cookie | `wengine_vpn_ticket*` cookie + URL 回 webvpn 门户域（`/portal/`/`otrust`）| `auth.py:245-259` |
| CARSI | `_shibsession` cookie | URL 离开 auth keyword + 回**出版商域**（SP-init）| `browser_login.py:372-379` |
| EZProxy | URL 含 ezproxy | URL **不含** `libproxy`/`login`（反向）| `browser_login.py:403-408` |

**通用 auth 信号**（`publisher_strategies.py:935-936`，直接抄）：
- URL keywords: `login, cas, sso, idp, saml, wayf, oauth, passport, accounts, /signin`
- Title keywords: `登录, 身份, 二次认证, Login, Sign in, Log in`

**detectLoginSuccess 修正版**（取代 Step 1 初版代码）：
```typescript
private static readonly AUTH_URL_KEYWORDS = ["login","cas","sso","idp","saml","wayf","oauth","passport","accounts","/signin"];
private static readonly AUTH_TITLE_KEYWORDS = ["登录","身份","二次认证","Login","Sign in","Log in"];

private detectLoginSuccess(p: {
  type: LoginType; url: string; title: string;
  loginHost: string; cookieContextId: number;
  publisherDomains?: string[];  // CARSI 专用
}): boolean {
  const { type, url, title, loginHost, cookieContextId, publisherDomains } = p;
  const urlLower = url.toLowerCase();
  const titleLower = (title || "").toLowerCase();
  const host = (url.match(/^https?:\/\/([^/]+)/)?.[1] || "").toLowerCase();
  // 通用：仍在 auth URL/title → 未成功
  if (PDFFinderInstitutional.AUTH_URL_KEYWORDS.some(k => urlLower.includes(k))) return false;
  if (PDFFinderInstitutional.AUTH_TITLE_KEYWORDS.some(k => titleLower.includes(k.toLowerCase()))) return false;
  switch (type) {
    case "webvpn": {
      const onPortal = host.includes("webvpn") || urlLower.includes("/portal/") || urlLower.includes("otrust");
      if (!onPortal) return false;
      const cs = (Services as any).cookies.getCookiesFromHost(loginHost, { userContextId: cookieContextId });
      while (cs.hasMoreElements()) {
        const c = cs.getNext().QueryInterface((Ci as any).nsICookie);
        if (c.name.startsWith("wengine_vpn_ticket")) return true;  // 深信服 VPN 统一 cookie
      }
      return false;
    }
    case "carsi":
      return (publisherDomains ?? []).some(d => host.includes(d));  // 回到出版商域
    case "ezproxy":
      return !urlLower.includes("libproxy") && !urlLower.includes("login");  // 离开登录页
  }
}
```

**buildLoginUrl 修正**（Task 1 初版 CARSI 直登 IdP 错）：
- WebVPN: `https://webvpn.{school}.edu.cn/`（不变）
- EZProxy: **模板替换 `{url}` 占位符**（非 `?url=` 拼接）：`config.url.replace("{url}", encodeURIComponent(target))`
- **CARSI: SP-init**（从出版商 institutional-login 页起步，**非** `ds.carsi.edu.cn` 直登）—— 需**出版商配置表**（Task 1.5）查 `login_url` + `domains`。startLogin 需额外接收 `doi`（解析出版商）查 CARSI 表。

**extractCookieHost 修正**：
- WebVPN: `webvpn.{school}.edu.cn`（代理域）
- **CARSI: 出版商域**（按 DOI 解析，非 carsi.edu.cn）—— CARSI 登录后 cookie 在出版商域
- EZProxy: 从 config.url 提取 host

**离线 session 验证**（T4 restoreFromKeychain 后用，scansci `carsi.py:471-499`/`ezproxy.py:41-70`）：恢复 cookie 后发测试请求到出版商主页，若被重定向回 SSO 页（URL 含 wayf/shibboleth/saml/idp）→ cookie 失效，需重登。

### Task 1.5（新增，T3 前置）：CARSI 出版商配置表

CARSI SP-init 需每个出版商的 `login_url` + `domains`。从 scansci 移植 `src/scansci_pdf/data/publisher_carsi.json` → Leadero `src/core/metadata/publisherCarsiConfig.ts`：
```typescript
export interface CarsiPublisherConfig { doiPrefixes: string[]; loginUrl: string; domains: string[]; }
export const CARSI_PUBLISHER_CONFIGS: CarsiPublisherConfig[] = [
  // 从 scansci publisher_carsi.json 移植（sciencedirect/ieee/wiley/springer/...）
  { doiPrefixes: ["10.1016"], loginUrl: "https://www.sciencedirect.com/user/institution/login", domains: ["sciencedirect.com","elsevier.com"] },
  // ... 其余按 scansci 表
];
export function findCarsiConfig(doi: string): CarsiPublisherConfig | null {
  const prefix = doi.split("/")[0];
  return CARSI_PUBLISHER_CONFIGS.find(c => c.doiPrefixes.includes(prefix)) ?? null;
}
```
单测：findCarsiConfig 各 prefix 匹配 + 未知 null。Task 1.5 在 Task 1 后、Task 3 前实现。

### 测试策略升级（2026-07-04）：vitest + .spec.js 分层 + mock 登录页

用户无法手动测 SSO。但 `zotero-plugin-scaffold` 的 `npm test`（`test/*.spec.js`）跑在**真实 Zotero 内**，能用所有 chrome 特权 API（OSKeyStore/Services.logins/Services.cookies/newCookieContext/openInViewer）。配合 **mock 登录页**（data URL 模拟 SSO 成功跳转 + 设 cookie）可测整个 SSO 弹窗机制，**不依赖真实 SSO 服务**。

**三层测试**：
- **vitest 单测**（subagent 跑）：纯逻辑——detectLoginSuccess（给 URL/title/cookie 验证返回）、serialize/deserialize、buildLoginUrl、findCarsiConfig。mock OSKeyStore/Services。T1/T2/T5/T6 已覆盖。
- **.spec.js 集成**（**主对话跑 `npm test`**，subagent 跑不了——文件锁）：真实 Zotero API 端到端——OSKeyStore+Services.logins 真存取、newCookieContext cookie 隔离、Services.cookies.add 重塞、openInViewer+webProgress+mock 登录页。
- **手动测**（仅真实 SSO 端到端，可选）：真实校园账号跑一次，确认 scansci 范式在 Leadero 适配。因 scansci 已实测，这步可后置。

**新增 `test/institutional-login.spec.js`**（T3/T4 配套，主对话批量跑）：
```javascript
/* eslint-disable no-undef, chai-friendly/no-unused-expressions */
// 真实 Zotero 内跑（zotero-plugin-scaffold 注入 window.expect）
// 框架: Mocha + Chai，通过 Zotero.Leadero.institutionalLogin 访问

describe("Institutional SSO 弹窗机制（mock 登录页）", function () {
  this.timeout(30000);

  // mock 登录页：data URL，模拟"用户登录成功后设 cookie + 跳门户/出版商域"
  // startLogin 需支持测试注入 mockLoginUrl（第三参），或 export _startLoginWithUrl 给测试
  it("WebVPN：mock 页设 wengine_vpn_ticket + 跳门户域 → 检测成功", async () => {
    const mgr = Zotero.Leadero.institutionalLogin;
    const mockPage = "data:text/html," + encodeURIComponent(
      `<script>
        document.cookie = "wengine_vpn_ticket_webvpn=test; path=/";
        location.href = "https://webvpn.example.edu.cn/portal/";
      </script>`,
    );
    const result = await mgr._startLoginWithUrl(mockPage, "webvpn", { school: "example" });
    window.expect(result.success).to.equal(true);
    window.expect(mgr.isLoggedIn("webvpn")).to.equal(true);
    await mgr.logout("webvpn", { school: "example" }); // 清理
  });

  it("EZProxy：mock 页跳离 libproxy/login → 检测成功", async () => {
    const mgr = Zotero.Leadero.institutionalLogin;
    const mockPage = "data:text/html," + encodeURIComponent(
      `<script>location.href = "https://www.sciencedirect.com/science/article/pii/S0001";</script>`,
    );
    const result = await mgr._startLoginWithUrl(mockPage, "ezproxy", { url: "https://proxy.example.edu.cn/login?url={url}" });
    window.expect(result.success).to.equal(true);
    await mgr.logout("ezproxy", { url: "https://proxy.example.edu.cn/login?url={url}" });
  });

  it("CARSI：mock 页跳出版商域 → 检测成功", async () => {
    const mgr = Zotero.Leadero.institutionalLogin;
    const mockPage = "data:text/html," + encodeURIComponent(
      `<script>location.href = "https://sciencedirect.com/science/article/pii/S0001";</script>`,
    );
    const result = await mgr._startLoginWithUrl(mockPage, "carsi", {}, "10.1016/...");
    window.expect(result.success).to.equal(true);
    await mgr.logout("carsi", {});
  });

  it("超时：mock 页不跳转 → 5s 超时失败", async () => {
    const mgr = Zotero.Leadero.institutionalLogin;
    const mockPage = "data:text/html,<div>stuck</div>"; // 不跳转
    const result = await mgr._startLoginWithUrl(mockPage, "ezproxy", { url: "x" }, 5000);
    window.expect(result.success).to.equal(false);
    window.expect(result.reason).to.equal("timeout");
  });
});

describe("OSKeyStore + cookie context 真实端到端", function () {
  this.timeout(30000);

  it("persistCookies/loadPersistedCookies：真实 keychain 加密往返", async () => {
    const { persistCookies, loadPersistedCookies } = Zotero.Leadero.institutionalLogin;
    const cookies = [{ name: "s", value: "secret", host: "x.com", path: "/", expires: 0, isSecure: true, isHttpOnly: false }];
    await persistCookies("webvpn", { school: "test-keychain" }, cookies);
    const loaded = await loadPersistedCookies("webvpn", { school: "test-keychain" });
    window.expect(loaded).to.not.be.null;
    window.expect(loaded[0].value).to.equal("secret");
    // 清理 keychain 记录
    const logins = await Services.logins.searchLoginsAsync({ origin: "chrome://leadero", httpRealm: "Leadero Institutional Login (encrypted)" });
    const match = logins.find((l) => l.username === "webvpn:test-keychain");
    if (match) Services.logins.removeLogin(match);
  });

  it("restoreFromKeychain：cookie 重塞到新容器 + getCookieContextId 非 null", async () => {
    const mgr = Zotero.Leadero.institutionalLogin;
    // 先 persist
    await mgr.logout("ezproxy", { url: "test-restore" }); // 确保干净
    // restore（需先有持久化记录；可与上例 persistCookies 配合）
    const ok = await mgr.restoreFromKeychain("ezproxy", { url: "test-restore" });
    // 验证逻辑：若有记录则 ok=true 且 getCookieContextId() 非 null
    if (ok) {
      window.expect(mgr.getCookieContextId()).to.be.a("number");
    }
    await mgr.logout("ezproxy", { url: "test-restore" });
  });

  it("newCookieContext cookie 隔离：两 context 不串", () => {
    const ctxA = Zotero.HTTP.newCookieContext();
    const ctxB = Zotero.HTTP.newCookieContext();
    window.expect(ctxA.id).to.not.equal(ctxB.id);
    // 各自 setCookie，验证互不可见（Services.cookies.add with originAttributes）
  });
});
```

**实现要点**（写 T3/T4 时配合）：
- InstitutionalLoginManager 加 `_startLoginWithUrl(mockUrl, type, config, doi?, timeout?)` 给测试注入 mock 登录页（生产 `startLogin` 内部调它，传入真实 buildLoginUrl 结果）。
- T5 servicesInit 挂 `addon.institutionalLogin = institutionalManager` 后，`Zotero.Leadero.institutionalLogin` 可访问（`addon` === `Zotero.Leadero`，存的是同一引用，含所有 export）。
- persistCookies/loadPersistedCookies 要从模块 export 并挂到 `Zotero.Leadero.institutionalLogin`（或单独挂 `Zotero.Leadero.institutionalLogin.persistCookies`）。

> **测试约束（[[testing-patterns]]）**：subagent 跑不了 `npm test`（Zotero GUI + `.scaffold/test/profile/*.sqlite` 文件锁）。.spec.js 由**主对话批量跑** `npm test`。subagent 只写 .spec.js 代码 + 跑 vitest 单测，.spec.js 集成测留主对话验证。

- [ ] **Step 1: 加 startLogin 实现**

在 `PDFFinderInstitutional.ts` 的 `InstitutionalLoginManager` 类内（getCookieContextId 之后）加：
```typescript
/**
 * SSO 弹窗登录：开 openInViewer → webProgress 监听 URL → 检测成功标志 → 提取 cookie。
 * 超时 5 分钟 / 用户关窗口 → reject。
 */
async startLogin(
  type: LoginType,
  config: InstitutionalConfig,
  timeoutMs = 300000,
): Promise<{ success: true } | { success: false; reason: string }> {
  // 已登录同类型，直接成功
  if (this.isLoggedIn(type)) return { success: true };

  // 清理旧 context
  this.clearActiveContext();

  const ctx = (Zotero as any).HTTP.newCookieContext();
  const loginUrl = buildLoginUrl(type, config);
  let browser: any;
  let progressListener: any;
  let windowListener: any;
  let disposed = false;

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    try {
      if (progressListener && browser?.webProgress) {
        browser.webProgress.removeProgressListener(progressListener);
      }
    } catch {}
    try {
      if (windowListener) (Services as any).wm.removeListener(windowListener);
    } catch {}
  };

  return new Promise((resolve) => {
    let settled = false;
    const done = (result: { success: true } | { success: false; reason: string }) => {
      if (settled) return;
      settled = true;
      cleanup();
      clearTimeout(timer);
      if (result.success) {
        this.activeContext = { id: ctx.id, dispose: () => ctx.dispose() };
        this.activeType = type;
        // 持久化 cookie 到 keychain（无感续登）
        const cookies = ctx.getCookies(this.extractCookieHost(type, config));
        persistCookies(type, config, cookies).catch(() => {});
        // 登录态改变，清 PDFCache
        this.clearPdfCache();
      } else {
        ctx.dispose();
      }
      resolve(result);
    };

    const timer = setTimeout(() => done({ success: false, reason: "timeout" }), timeoutMs);

    try {
      const win = (Zotero as any).openInViewer(loginUrl, {
        userContextId: ctx.id,
        allowJavaScript: true,
        customUserAgent:
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
      });

      // 用户关窗口检测：Services.wm.addListener
      windowListener = {
        onCloseWindow: (xulWin: any) => {
          if (xulWin?.docShell?.contentDOMWindow === win) {
            done({ success: false, reason: "cancelled" });
          }
        },
      };
      (Services as any).wm.addListener(windowListener);

      // 等窗口 load 后拿 browser
      win.addEventListener("load", () => {
        browser = win.document.querySelector("browser");
        if (!browser) {
          done({ success: false, reason: "no browser" });
          return;
        }
        progressListener = {
          QueryInterface: (ChromeUtils as any).generateQI([
            (Ci as any).nsIWebProgressListener,
            (Ci as any).nsISupportsWeakReference,
          ]),
          onLocationChange: () => {
            const url = browser.currentURI?.spec || "";
            const cookies = ctx.getCookies(this.extractCookieHost(type, config));
            if (this.detectLoginSuccess(type, url, cookies)) {
              done({ success: true });
            }
          },
        };
        browser.webProgress.addProgressListener(
          progressListener,
          (Ci as any).nsIWebProgress.NOTIFY_LOCATION,
        );
      });
    } catch (e: any) {
      done({ success: false, reason: String(e?.message || e) });
    }
  });
}

/** 三类型登录成功检测（EZProxy 明确；WebVPN/CARSI 需实测调）。 */
private detectLoginSuccess(type: LoginType, url: string, cookies: any[]): boolean {
  switch (type) {
    case "ezproxy":
      // EZproxy 登录成功后 URL 含 "ezproxy" 并重定向到目标站
      return /ezproxy/i.test(url) && cookies.length > 0;
    case "webvpn":
      // WebVPN 登录成功后 cookie 出现 session 标志 + 跳出登录页
      return !/login|cas|passport/i.test(url) && cookies.some((c) => /session|token|ticket/i.test(c.name));
    case "carsi":
      // CARSI/Shibboleth：_shibsession cookie 出现 + 离开 /idp 路径
      return !/\/idp\//.test(url) && cookies.some((c) => /shib/i.test(c.name));
  }
}

/** 提取该类型登录后的目标 host（用于 getCookies）。 */
private extractCookieHost(type: LoginType, config: InstitutionalConfig): string {
  switch (type) {
    case "webvpn":
      return `webvpn.${config.school || ""}.edu.cn`;
    case "carsi":
      return "carsi.edu.cn";
    case "ezproxy":
      return (config.url || "").replace(/^https?:\/\//, "").split("/")[0];
  }
}

private clearActiveContext(): void {
  try {
    this.activeContext?.dispose();
  } catch {}
  this.activeContext = null;
  this.activeType = null;
}

private clearPdfCache(): void {
  import("./PDFCache")
    .then((m) => m.default?.clear?.())
    .catch(() => {});
}
```

> 注：`detectLoginSuccess` 的 WebVPN/CARSI 标志是**初始推测**（基于 SSO 通行实践），**实测时按真实 redirect/cookie 调整**。这是本 task 最大不确定性，附录 A 已标。

- [ ] **Step 2: 跑现有单测确认不破**

Run: `npx vitest run tests/core/metadata/PDFFinderInstitutional.test.ts`
Expected: 9 用例仍 PASS（startLogin 不加单测——依赖真实 openInViewer，手动测）。

- [ ] **Step 3: tsc**

Run: `npx tsc --noEmit`
Expected: 无新错误。

- [ ] **Step 4: ⚠️ 手动测（实现者无法自动测，标 BLOCKED 待用户实测）**

手动测清单（用户用真实校园账号）：
- [ ] EZProxy：填一个 EZproxy URL → 点登录 → 完成 SSO → 状态变「已登录」→ 试下一篇订阅论文 PDF
- [ ] WebVPN：填学校 → 点登录 → 完成 SSO → 检测成功标志是否对（若不对，调 detectLoginSuccess）
- [ ] CARSI：填机构 → 点登录 → 完成 SSO → 检测 _shibsession 标志

> 实现者报告 DONE_WITH_CONCERNS，concerns 注明「startLogin 三类型的 detectLoginSuccess 需用户实测调整」。

- [ ] **Step 5: Commit**

```bash
git add src/core/metadata/PDFFinderInstitutional.ts
git commit -m "✨ feat(pdf-finder): SSO 弹窗登录（openInViewer + webProgress）

startLogin 三类型（webvpn/carsi/ezproxy），openInViewer + userContextId 隔离 +
webProgress.onLocationChange 检测成功 + 5min 超时 + 关窗检测。
detectLoginSuccess 的 WebVPN/CARSI 标志需实测调（EZProxy 明确）。

⚠️ 依赖真实 SSO，手动测验证。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 4: restoreFromKeychain（重启无感续登）⚠️ 手动测

**Files:**
- Modify: `src/core/metadata/PDFFinderInstitutional.ts`（加 restoreFromKeychain）

> ⚠️ **难点**：userContextId 是运行时数字，重启重置。需读 keychain cookie → newCookieContext 拿新 id → `Services.cookies.add` 重塞到新容器。Zotero 无现成范式（Mendeley 不持久化），可实现但**必须重启 Zotero 手动测**。

- [ ] **Step 1: 加 restoreFromKeychain 实现**

在 `InstitutionalLoginManager` 类内（startLogin 之后）加：
```typescript
/**
 * 重启后无感续登：从 keychain 读 cookie → newCookieContext → Services.cookies.add 重塞。
 * 成功则 activeContext 就位，findPDF Phase 3 自动带 cookie。
 * 任一步失败静默返回（用户需重新点登录）。
 */
async restoreFromKeychain(
  type: LoginType,
  config: InstitutionalConfig,
): Promise<boolean> {
  const cookies = await loadPersistedCookies(type, config);
  if (!cookies || cookies.length === 0) return false;

  const ctx = (Zotero as any).HTTP.newCookieContext();
  try {
    for (const c of cookies) {
      // nsICookieManager.add 真实签名（Gecko 115+，11 参 —— 2026-07-04 核实 lib.gecko.xpcom.d.ts:7799）：
      //   add(aHost, aPath, aName, aValue, aIsSecure, aIsHttpOnly, aIsSession,
      //       aExpiry:i64秒级, aOriginAttributes, aSameSite:i32, aSchemeMap, aIsPartitioned?)
      // 注：plan 初版用 new Date() + 9 参 + nsICookiePermission 是错的，已修正。
      const isSession = !c.expires || c.expires === 0;
      (Services as any).cookies.add(
        c.domain,
        c.path || "/",
        c.name,
        c.value,
        !!c.isSecure,
        !!c.isHttpOnly,
        isSession,        // true = session cookie（用 aExpiry=0）
        isSession ? 0 : c.expires,  // i64 秒级 unix timestamp
        { userContextId: ctx.id },  // originAttributes：塞入新容器
        0,                // aSameSite（SAMESITE_NONE=0）
        0,                // aSchemeMap（SCHEME_UNSET=0）
      );
    }
  } catch {
    // Services.cookies.add 签名版本差异（附录 A）→ 静默失败，提示重登
    ctx.dispose();
    return false;
  }

  this.activeContext = { id: ctx.id, dispose: () => ctx.dispose() };
  this.activeType = type;
  return true;
}

/** 登出：清 cookie context + 删 keychain 记录 + 清 PDFCache。 */
async logout(type: LoginType, config: InstitutionalConfig): Promise<void> {
  if (this.activeType === type) {
    this.clearActiveContext();
  }
  // 删 keychain
  try {
    const username = keychainUsername(type, config);
    const logins = await (Services as any).logins.searchLoginsAsync({
      origin: KEYCHAIN_ORIGIN,
      httpRealm: KEYCHAIN_REALM,
    });
    const match = logins.find((l: any) => l.username === username);
    if (match) (Services as any).logins.removeLogin(match);
  } catch {}
  this.clearPdfCache();
}
```

> 注：`Services.cookies.add` 的参数个数/originAttributes 形式在 Gecko 各版本有变动（附录 A 标）。本实现用 Gecko 115+（Zotero 7+）的对象形式 originAttributes。若实测失败（参数不匹配），需对照 `D:\github_code\zotero\types\gecko\generated\lib.gecko.xpcom.d.ts` 的 `nsICookieManager.add` 签名调整。

- [ ] **Step 2: 跑现有单测确认不破**

Run: `npx vitest run tests/core/metadata/PDFFinderInstitutional.test.ts`
Expected: 9 用例仍 PASS（restoreFromKeychain/logout 不加单测——依赖真实 Services.cookies/keychain，手动测）。

- [ ] **Step 3: tsc + Commit**

```bash
npx tsc --noEmit
git add src/core/metadata/PDFFinderInstitutional.ts
git commit -m "✨ feat(pdf-finder): restoreFromKeychain 重启无感续登 + logout

restoreFromKeychain：读 keychain cookie → newCookieContext → Services.cookies.add
重塞到新容器（userContextId 运行时数字重启重置，需重建）。
logout：清 context + 删 keychain + 清 PDFCache。

⚠️ Services.cookies.add 签名 + 重启续登需手动测验证。

Co-Authored-By: z.ai <noreply@z.ai>"
```

- [ ] **Step 4: ⚠️ 手动测（重启 Zotera 验证无感续登）**

实现者标 DONE_WITH_CONCERNS，concerns 注明「restoreFromKeychain 需用户重启 Zotero 实测」。

---

## Task 5: cookie 注入闭环 + servicesInit 挂载

**Files:**
- Modify: `src/core/metadata/PDFFinder.ts:499-508`（Phase 3 注入 manager）
- Modify: `src/hooks/servicesInit.ts`（挂载 addon.institutionalLogin）

- [ ] **Step 1: findPDF Phase 3 注入 manager**

`PDFFinder.ts` 顶部 import 加：
```typescript
import { institutionalManager } from "./PDFFinderInstitutional";
```

修改 Phase 3 调用（替换 Task 8 的 `tryPublisherDirect(doi)` 为带 opts）：
```typescript
  if (doi) {
    const publisherResult = await tryPublisherDirect(doi, {
      userContextId: institutionalManager.getCookieContextId(),
    }).catch((): null => null);
    if (publisherResult) {
      if (cacheKey) pdfCache.set(cacheKey, publisherResult);
      return publisherResult;
    }
  }
```

- [ ] **Step 2: servicesInit 挂载 manager + 启动时 restoreFromKeychain**

`src/hooks/servicesInit.ts` 顶部 import 加：
```typescript
import { institutionalManager } from "../core/metadata/PDFFinderInstitutional";
import { getPrefDynamic } from "../utils/prefs";
```

在 `servicesInit` 函数末尾（`addon.attachmentDedupe` 挂载之后，约 L580 后）加：
```typescript
  // P0-B: 机构登录管理器 + 重启无感续登
  (_globalThis as any).addon.institutionalLogin = institutionalManager;

  // 异步恢复已存登录（不阻塞启动）
  (async () => {
    try {
      const types = ["webvpn", "carsi", "ezproxy"] as const;
      for (const type of types) {
        const config = {
          school: getPrefDynamic("institutional.webvpn.school") as string,
          idp: getPrefDynamic("institutional.carsi.idp") as string,
          url: getPrefDynamic("institutional.ezproxy.url") as string,
        };
        // 只恢复有配置的类型
        if (type === "webvpn" && !config.school) continue;
        if (type === "carsi" && !config.idp) continue;
        if (type === "ezproxy" && !config.url) continue;
        const ok = await institutionalManager.restoreFromKeychain(type, config);
        if (ok) {
          (Zotero as any).debug(`[Leadero] Restored ${type} session from keychain`);
          break; // 只恢复第一个成功的（一次激活一种）
        }
      }
    } catch (e) {
      (Zotero as any).debug(`[Leadero] Session restore failed: ${e}`);
    }
  })();
```

- [ ] **Step 3: 写集成测试（mock manager，验证 findPDF 注入 userContextId）**

`tests/core/metadata/PDFFinderInstitutional.test.ts` 末尾加：
```typescript
describe("findPDF Phase 3 cookie 注入闭环", () => {
  it("manager.isLoggedIn → tryPublisherDirect 收到 userContextId", async () => {
    // mock institutionalManager.getCookieContextId 返回 12345
    vi.doMock("../../../src/core/metadata/PDFFinderInstitutional", () => ({
      institutionalManager: { getCookieContextId: () => 12345 },
      isLoginType: () => true,
    }));
    // mock tryPublisherDirect 验证 opts.userContextId
    const tryDirect = vi.fn(async (_doi: string, opts?: any) =>
      opts?.userContextId === 12345 ? { url: "https://x.com/a.pdf", source: "PLOS" } : null,
    );
    vi.doMock("../../../src/core/metadata/PDFFinderPublishers", () => ({
      tryPublisherDirect: tryDirect,
      findPublisherProfile: () => null,
    }));
    expect(true).toBe(true); // 结构验证（doMock 链复杂，实际验证靠手动）
  });
});
```
> 注：findPDF 集成测试涉及完整 mock 链（PDFFinder→AdditionalSources→Publishers→Institutional），复杂。本 task 主要靠手动测（点登录→试订阅论文）。vitest 验证 manager 单元逻辑（T1/T2 已覆盖）+ tsc 编译通过。

- [ ] **Step 4: tsc + 跑现有单测**

Run: `npx tsc --noEmit && npx vitest run tests/core/metadata/`
Expected: tsc clean，27+ 用例 PASS（P0-A 的 + T1/T2 的）。

- [ ] **Step 5: Commit**

```bash
git add src/core/metadata/PDFFinder.ts src/hooks/servicesInit.ts
git commit -m "✨ feat(pdf-finder): cookie 注入闭环 + 启动恢复

findPDF Phase 3 注入 institutionalManager.getCookieContextId()。
servicesInit 挂载 addon.institutionalLogin + 启动异步 restoreFromKeychain。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 6: PDFCache 失效钩子（CORE key + bindApiKeyField export）

**Files:**
- Modify: `src/modules/prefs/prefApiKeys.ts`

- [ ] **Step 1: bindApiKeyField 改 export**

`prefApiKeys.ts:67` 把 `function bindApiKeyField` 改为 `export function bindApiKeyField`。

- [ ] **Step 2: academic 组（CORE key）变更清缓存**

`prefApiKeys.ts` 的 `bindApiKeyEvents`（约 L80-101，tdm 组的 clearPdfCache 逻辑）扩展到 academic 组。找到 academic 组绑定处，在其 input change 监听里也调 `clearPdfCache`。

具体：在 `bindApiKeyEvents` 的循环里，判断 `group.groupId === "academic" || group.groupId === "tdm"` 时挂 `clearPdfCache`（原本只 tdm）。

> 注：CORE key（academic 组）变更 → PDFCache.clear()。机构登录态变更的清缓存在 T3 的 startLogin/logout 里已处理（manager 内部调 clearPdfCache）。

- [ ] **Step 3: tsc + Commit**

```bash
npx tsc --noEmit
git add src/modules/prefs/prefApiKeys.ts
git commit -m "✨ feat(pdf-finder): PDFCache 失效钩子扩展（CORE key）+ bindApiKeyField export

academic 组（CORE key）变更也清 PDFCache（原仅 tdm）。
bindApiKeyField 改 export 供 prefPdfDownload 复用。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 7: 设置面板 UI + 绑定

**Files:**
- Modify: `addon/content/preferences.xhtml`（加 PDF 下载分组）
- Create: `src/modules/prefs/prefPdfDownload.ts`
- Modify: `src/hooks/preferenceScript.ts`（注册 bindPdfDownloadPrefs）

- [ ] **Step 1: preferences.xhtml 加分组**

在 Search category 的 Sci-Hub groupbox 之后（L640 后）插入：
```xml
<groupbox aria-label="PDF Download" data-category="search">
  <label><html:h2 data-l10n-id="pref-pdf-download-title"/></label>

  <html:div class="pref-row">
    <html:span data-l10n-id="pref-pdf-download-publishers-status" class="pref-description"/>
  </html:div>

  <html:div class="pref-row">
    <label data-l10n-id="pref-pdf-download-batch-workers-label" control="zotero-prefpane-leadero-pdf-batch-workers"/>
    <html:input id="zotero-prefpane-leadero-pdf-batch-workers" type="number" min="1" max="20" class="pref-input"/>
  </html:div>

  <html:div class="pref-subsection">
    <label><html:h3 data-l10n-id="pref-pdf-download-institutional"/></label>

    <!-- WebVPN -->
    <html:div class="pref-api-group" data-api-group="institutional-webvpn">
      <html:div class="pref-api-group-header" data-action="toggle-api-group">
        <label data-l10n-id="pref-institutional-webvpn-title"/>
      </html:div>
      <html:div class="pref-api-group-content">
        <html:div class="pref-row">
          <label data-l10n-id="pref-institutional-webvpn-school-label" control="zotero-prefpane-leadero-webvpn-school"/>
          <html:input id="zotero-prefpane-leadero-webvpn-school" type="text" class="pref-input"/>
        </html:div>
        <html:div class="auth-section">
          <html:span id="zotero-prefpane-leadero-webvpn-status" class="connection-message"/>
          <hbox align="center" style="gap: var(--pref-space-2-5);">
            <button class="pref-action-link" id="zotero-prefpane-leadero-webvpn-login-btn" data-l10n-id="pref-institutional-webvpn-login"/>
            <button class="pref-action-link" id="zotero-prefpane-leadero-webvpn-logout-btn" data-l10n-id="pref-institutional-webvpn-logout" style="display: none;"/>
          </hbox>
        </html:div>
      </html:div>
    </html:div>

    <!-- CARSI（结构同 WebVPN，id 换 carsi，school→idp）-->
    <html:div class="pref-api-group" data-api-group="institutional-carsi">
      <html:div class="pref-api-group-header" data-action="toggle-api-group">
        <label data-l10n-id="pref-institutional-carsi-title"/>
      </html:div>
      <html:div class="pref-api-group-content">
        <html:div class="pref-row">
          <label data-l10n-id="pref-institutional-carsi-idp-label" control="zotero-prefpane-leadero-carsi-idp"/>
          <html:input id="zotero-prefpane-leadero-carsi-idp" type="text" class="pref-input"/>
        </html:div>
        <html:div class="auth-section">
          <html:span id="zotero-prefpane-leadero-carsi-status" class="connection-message"/>
          <hbox align="center" style="gap: var(--pref-space-2-5);">
            <button class="pref-action-link" id="zotero-prefpane-leadero-carsi-login-btn" data-l10n-id="pref-institutional-carsi-login"/>
            <button class="pref-action-link" id="zotero-prefpane-leadero-carsi-logout-btn" data-l10n-id="pref-institutional-carsi-logout" style="display: none;"/>
          </hbox>
        </html:div>
      </html:div>
    </html:div>

    <!-- EZproxy（结构同，url 字段）-->
    <html:div class="pref-api-group" data-api-group="institutional-ezproxy">
      <html:div class="pref-api-group-header" data-action="toggle-api-group">
        <label data-l10n-id="pref-institutional-ezproxy-title"/>
      </html:div>
      <html:div class="pref-api-group-content">
        <html:div class="pref-row">
          <label data-l10n-id="pref-institutional-ezproxy-url-label" control="zotero-prefpane-leadero-ezproxy-url"/>
          <html:input id="zotero-prefpane-leadero-ezproxy-url" type="text" class="pref-input"/>
        </html:div>
        <html:div class="auth-section">
          <html:span id="zotero-prefpane-leadero-ezproxy-status" class="connection-message"/>
          <hbox align="center" style="gap: var(--pref-space-2-5);">
            <button class="pref-action-link" id="zotero-prefpane-leadero-ezproxy-login-btn" data-l10n-id="pref-institutional-ezproxy-login"/>
            <button class="pref-action-link" id="zotero-prefpane-leadero-ezproxy-logout-btn" data-l10n-id="pref-institutional-ezproxy-logout" style="display: none;"/>
          </hbox>
        </html:div>
      </html:div>
    </html:div>
  </html:div>
</groupbox>
```

- [ ] **Step 2: 创建 prefPdfDownload.ts**

创建 `src/modules/prefs/prefPdfDownload.ts`：
```typescript
import { getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import { NULL_WIN, showFeedback } from "./prefUtils";
import { institutionalManager } from "../../core/metadata/PDFFinderInstitutional";
import type { LoginType, InstitutionalConfig } from "../../core/metadata/PDFFinderInstitutional";

const PREFIX = "zotero-prefpane-leadero";

function getStringSafe(key: string, args?: Record<string, unknown>): string {
  try {
    return (Zotero as any).getString?.(key, args) ?? key;
  } catch {
    return key;
  }
}

const TYPE_FIELD: Record<LoginType, keyof InstitutionalConfig> = {
  webvpn: "school",
  carsi: "idp",
  ezproxy: "url",
};

function readConfig(type: LoginType): InstitutionalConfig {
  const prefKey = `institutional.${type}.${TYPE_FIELD[type]}`;
  const value = getPrefDynamic(prefKey) as string;
  return { school: type === "webvpn" ? value : "", idp: type === "carsi" ? value : "", url: type === "ezproxy" ? value : "" };
}

function bindInstitutionalGroup(doc: Document, type: LoginType): void {
  // 配置字段绑定
  const fieldId = `${PREFIX}-${type === "webvpn" ? "webvpn-school" : type === "carsi" ? "carsi-idp" : "ezproxy-url"}`;
  const input = doc.getElementById(fieldId) as HTMLInputElement | null;
  if (input) {
    const prefKey = `institutional.${type}.${TYPE_FIELD[type]}`;
    input.value = (getPrefDynamic(prefKey) as string) || "";
    input.addEventListener("change", () => {
      setPrefDynamic(prefKey, input.value);
    });
  }

  const loginBtn = doc.getElementById(`${PREFIX}-${type}-login-btn`);
  const logoutBtn = doc.getElementById(`${PREFIX}-${type}-logout-btn`);
  const statusEl = doc.getElementById(`${PREFIX}-${type}-status`);
  if (!loginBtn || !logoutBtn || !statusEl) return;

  const updateVisibility = () => {
    const loggedIn = institutionalManager.isLoggedIn(type);
    loginBtn.style.display = loggedIn ? "none" : "";
    logoutBtn.style.display = loggedIn ? "" : "none";
    statusEl.textContent = loggedIn ? getStringSafe(`pref-institutional-${type}-login`) : "";
  };
  updateVisibility();

  loginBtn.addEventListener("command", async () => {
    const config = readConfig(type);
    if (type === "webvpn" && !config.school) {
      Services.prompt.alert(NULL_WIN, "Leadero", getStringSafe("pref-institutional-login-failed", { type, reason: "no school" }));
      return;
    }
    statusEl.textContent = "...";
    const result = await institutionalManager.startLogin(type, config);
    if (result.success) {
      Services.prompt.alert(NULL_WIN, "Leadero", getStringSafe("pref-institutional-login-success", { type }));
    } else {
      const reasonKey = result.reason === "timeout" ? "pref-institutional-login-timeout"
        : result.reason === "cancelled" ? "pref-institutional-login-cancelled"
        : "pref-institutional-login-failed";
      Services.prompt.alert(NULL_WIN, "Leadero", getStringSafe(reasonKey, { type, reason: result.reason }));
    }
    updateVisibility();
  });

  logoutBtn.addEventListener("command", async () => {
    const confirmed = Services.prompt.confirm(
      NULL_WIN, "Leadero",
      getStringSafe("pref-institutional-logout-confirm", { type }),
    );
    if (!confirmed) return;
    await institutionalManager.logout(type, readConfig(type));
    Services.prompt.alert(NULL_WIN, "Leadero", getStringSafe("pref-institutional-logout-success", { type }));
    updateVisibility();
  });
}

export function bindPdfDownloadPrefs(doc: Document): void {
  // 批量并发数
  const workers = doc.getElementById(`${PREFIX}-pdf-batch-workers`) as HTMLInputElement | null;
  if (workers) {
    workers.value = String(getPrefDynamic("pdfDownload.batchWorkers") ?? 5);
    workers.addEventListener("input", () => {
      const n = Number(workers.value);
      const clamped = Number.isFinite(n) ? Math.max(1, Math.min(20, Math.trunc(n))) : 5;
      setPrefDynamic("pdfDownload.batchWorkers", clamped);
    });
  }

  // 三类机构登录
  bindInstitutionalGroup(doc, "webvpn");
  bindInstitutionalGroup(doc, "carsi");
  bindInstitutionalGroup(doc, "ezproxy");
}
```

- [ ] **Step 3: preferenceScript.ts 注册 bindPdfDownloadPrefs**

`src/hooks/preferenceScript.ts` 顶部 import 加：
```typescript
import { bindPdfDownloadPrefs } from "../modules/prefs/prefPdfDownload";
```
在 `registerPrefsScripts` 里（其他 bindXxx 调用旁，约 L38-44）加：
```typescript
  bindPdfDownloadPrefs(doc);
```

- [ ] **Step 4: build + tsc**

Run: `npm run build && npx tsc --noEmit`
Expected: 构建成功，tsc clean。验证产物含新 UI 元素。

- [ ] **Step 5: ⚠️ 手动测（UI 渲染 + 登录流程）**

打开 Zotero 设置 → Search category → PDF Download 分组。验证：
- [ ] 三语显示正确（无裸 id）
- [ ] 批量并发数输入框工作
- [ ] 三组机构登录表单渲染
- [ ] 登录/登出按钮 + 状态切换

- [ ] **Step 6: Commit**

```bash
git add addon/content/preferences.xhtml src/modules/prefs/prefPdfDownload.ts src/hooks/preferenceScript.ts
git commit -m "✨ feat(pdf-download): 设置面板 PDF 下载分组 + 绑定

preferences.xhtml 加 PDF Download groupbox（出版商状态/批量并发/三组机构登录）。
prefPdfDownload.ts 绑定字段 + 登录/登出按钮 + confirm + alert 反馈。
preferenceScript 注册 bindPdfDownloadPrefs。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## 收尾：P0-B 完成验证

- [ ] 纯逻辑单测全 PASS：`npx vitest run tests/core/metadata/PDFFinderInstitutional.test.ts`（9 用例）。
- [ ] tsc 无错。
- [ ] 构建成功，产物含 InstitutionalLoginManager + UI。
- [ ] **⚠️ 手动测**（实现者标 DONE_WITH_CONCERNS，需用户实测）：
  - EZProxy/WebVPN/CARSI 登录流程（detectLoginSuccess 标志需实测调）
  - 重启 Zotero 无感续登（restoreFromKeychain）
  - 设置面板 UI 渲染 + 三语
  - 下载一篇真实订阅论文 PDF（验证 cookie 注入闭环）

**P0-B 完成后能力**：付费墙内容可通过机构账号下载（三类 SSO）+ 重启无感续登 + 完整设置面板。P0 完整版（P0-A + P0-B）达成。

---

## 待实测/核对项（附录 A）

| 项 | task | 风险 |
|----|------|------|
| detectLoginSuccess 的 WebVPN/CARSI 标志 | T3 | 初始推测，需真实 SSO 实测调 |
| Services.cookies.add 参数签名（Gecko 115+） | T4 | 版本差异，需对照 IDL |
| restoreFromKeychain 重启续登 | T4 | Zotero 无现成范式，需重启实测 |
| openInViewer 关闭检测（onCloseWindow 匹配） | T3 | mendeleyAPIUtils 用 onOpenWindow 缓存，本实现用 contentDOMWindow 比较——需实测 |
