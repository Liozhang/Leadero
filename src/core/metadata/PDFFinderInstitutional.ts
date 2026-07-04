import { findCarsiConfig } from "./publisherCarsiConfig";

export type LoginType = "webvpn" | "carsi" | "ezproxy";

export function isLoginType(s: unknown): s is LoginType {
  return s === "webvpn" || s === "carsi" || s === "ezproxy";
}

export interface InstitutionalConfig {
  school?: string;
  idp?: string;
  url?: string;
}

export interface SerializedCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  isSecure: boolean;
  isHttpOnly: boolean;
}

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
    if (typeof c?.name !== "string" || typeof c?.value !== "string" || typeof c?.domain !== "string") {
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

/**
 * 构造登录 URL（scansci 修正版）。
 * - WebVPN: https://webvpn.{school}.edu.cn/
 * - EZProxy: 模板替换 {url} 占位符（scansci 范式，非 ?url= 拼接）
 * - CARSI: SP-init —— 传 doi 时查出版商表得 loginUrl（institutional-login 端点），
 *   无 doi 或未知出版商时 fallback 到 ds.carsi.edu.cn（IdP 直登，仅供测试）。
 */
export function buildLoginUrl(type: LoginType, config: InstitutionalConfig, doi?: string): string {
  switch (type) {
    case "webvpn":
      return `https://webvpn.${config.school || ""}.edu.cn/`;
    case "ezproxy": {
      // scansci 修正：模板替换 {url}（config.url 形如 "https://proxy.x.edu.cn/login?url={url}"）
      const target = "https://www.sciencedirect.com";
      return (config.url || "").replace("{url}", encodeURIComponent(target));
    }
    case "carsi": {
      // SP-init：从出版商 institutional-login 端点起步（非 ds.carsi.edu.cn 直登 IdP）
      if (doi) {
        const cfg = findCarsiConfig(doi);
        if (cfg) return cfg.loginUrl;
      }
      return "https://ds.carsi.edu.cn/idp/profile/SAML2/Redirect/SSO";
    }
  }
}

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

export const KEYCHAIN_ORIGIN = "chrome://leadero";
export const KEYCHAIN_REALM = "Leadero Institutional Login (encrypted)";

// ── scansci 反向 URL 检测（publisher_strategies.py:935-936）──────────────────────
// 各 CAS/IdP cookie 名差异巨大，scansci 团队踩坑后统一用反向 URL 检测。
/** 出现在 URL 里 → 仍在登录流程（不算成功）。 */
export const AUTH_URL_KEYWORDS = [
  "login", "cas", "sso", "idp", "saml", "wayf", "oauth", "passport", "accounts", "/signin",
] as const;
/** 出现在 title 里 → 仍在登录流程。 */
export const AUTH_TITLE_KEYWORDS = ["登录", "身份", "二次认证", "Login", "Sign in", "Log in"] as const;

/** 从 URL 提取小写 host。 */
export function hostFromUrl(url: string): string {
  return (url.match(/^https?:\/\/([^/]+)/)?.[1] || "").toLowerCase();
}

/**
 * 三类型登录成功检测（scansci 反向 URL 范式，纯逻辑 —— cookies 作入参，不调 Services）。
 * 调用方（webProgress.onLocationChange）先经 ctx.getCookies(host) 取 cookies 再传入。
 *
 * 规则：
 *   1. 非 http(s) URL（about:blank/data:）→ false（避免初始空文档误判）
 *   2. 通用：URL 含 AUTH_URL_KEYWORDS 或 title 含 AUTH_TITLE_KEYWORDS → false
 *   3. WebVPN：回 webvpn 门户域（host 含 webvpn，或 URL 含 /portal/、/otrust）+ wengine_vpn_ticket* cookie
 *   4. CARSI（SP-init）：回到出版商域（publisherDomains 之一）
 *   5. EZProxy：离开 libproxy / login（反向）
 */
export function detectLoginSuccess(p: {
  type: LoginType;
  url: string;
  title?: string;
  cookies: { name: string }[];
  publisherDomains?: string[];
}): boolean {
  const { type, url, title, cookies, publisherDomains } = p;
  const urlLower = url.toLowerCase();
  // 1. 防御：非 http(s) 不算成功
  if (!urlLower.startsWith("http")) return false;
  // 2. 通用 auth 信号
  if (AUTH_URL_KEYWORDS.some((k) => urlLower.includes(k))) return false;
  const titleLower = (title || "").toLowerCase();
  if (AUTH_TITLE_KEYWORDS.some((k) => titleLower.includes(k.toLowerCase()))) return false;

  const host = hostFromUrl(url);
  switch (type) {
    case "webvpn": {
      const onPortal =
        host.includes("webvpn") || urlLower.includes("/portal/") || urlLower.includes("otrust");
      if (!onPortal) return false;
      return cookies.some((c) => c.name.startsWith("wengine_vpn_ticket")); // 深信服 VPN 统一 cookie
    }
    case "carsi":
      // SP-init：成功 = 回到出版商域
      return (publisherDomains ?? []).some((d) => host.includes(d.toLowerCase()));
    case "ezproxy":
      // 反向：离开 libproxy / login 页（ezproxy 子串在代理 URL 里始终存在，不能正向匹配）
      return !urlLower.includes("libproxy") && !urlLower.includes("login");
  }
}

/**
 * 取登录成功后 cookie 所在 host（供 ctx.getCookies）。
 * - WebVPN：webvpn 门户域（代理域，固定）
 * - CARSI：当前页 host（用户实际落地的出版商域），fallback publisherDomains[0]
 * - EZProxy：config.url 的 host（代理域，固定 —— EZProxy session cookie 在代理域）
 */
function cookieHostFor(
  type: LoginType,
  config: InstitutionalConfig,
  currentUrl: string,
  publisherDomains?: string[],
): string {
  const currentHost = hostFromUrl(currentUrl);
  switch (type) {
    case "webvpn":
      return `webvpn.${config.school || ""}.edu.cn`;
    case "carsi":
      return currentHost || publisherDomains?.[0] || "";
    case "ezproxy":
      return hostFromUrl(config.url || "") || currentHost;
  }
}

/** 从 cookie context 读指定 host 的 cookies（for-of 范式，参考 mendeleyAPIUtils:207）。 */
function readCookies(ctx: { getCookies: (host: string) => Iterable<{ name: string }> }, host: string): any[] {
  if (!host) return [];
  try {
    const out: any[] = [];
    for (const c of ctx.getCookies(host)) out.push(c);
    return out;
  } catch {
    return [];
  }
}

export class InstitutionalLoginManager {
  private activeContext: { id: number; dispose: () => void } | null = null;
  private activeType: LoginType | null = null;

  isLoggedIn(type: LoginType): boolean {
    return this.activeType === type && this.activeContext !== null;
  }

  getCookieContextId(): number | undefined {
    return this.activeContext?.id;
  }

  /**
   * SSO 弹窗登录入口（生产路径）。解析 login URL（CARSI 走 SP-init 出版商表），
   * 委托给 _startLoginWithUrl。测试用 _startLoginWithUrl 直接注入 mock 登录页 URL。
   */
  async startLogin(
    type: LoginType,
    config: InstitutionalConfig,
    opts: { doi?: string; timeoutMs?: number } = {},
  ): Promise<{ success: true } | { success: false; reason: string }> {
    if (this.isLoggedIn(type)) return { success: true };
    this.clearActiveContext();

    const publisherDomains =
      type === "carsi" && opts.doi ? findCarsiConfig(opts.doi)?.domains : undefined;
    const loginUrl = buildLoginUrl(type, config, opts.doi);
    return this._startLoginWithUrl(loginUrl, type, config, { ...opts, publisherDomains });
  }

  /**
   * 用指定 URL 开 SSO 弹窗，监听 webProgress 检测登录成功。
   * 范式参考 Zotero browserRequest.js（openInViewer + wm.addListener 关窗检测）
   * 与 mendeleyAPIUtils.js（cookieContext + webProgress.onLocationChange）。
   *
   * 成功：activeContext 就位 + 持久化 cookie + 清 PDFCache。
   * 失败（超时/用户关窗/异常）：dispose context，返回 reason。
   */
  async _startLoginWithUrl(
    loginUrl: string,
    type: LoginType,
    config: InstitutionalConfig,
    opts: { doi?: string; timeoutMs?: number; publisherDomains?: string[] } = {},
  ): Promise<{ success: true } | { success: false; reason: string }> {
    const timeoutMs = opts.timeoutMs ?? 300000;
    const publisherDomains =
      opts.publisherDomains ?? (type === "carsi" && opts.doi ? findCarsiConfig(opts.doi)?.domains : undefined);
    const ctx = (Zotero as any).HTTP.newCookieContext();

    // Promise executor 内变量需先声明再用（避免 TDZ）
    let browser: any;
    let progressListener: any;
    let wmListener: any;
    let openedXulWin: any;
    let lastUrl = "";
    let settled = false;
    let timer: ReturnType<typeof setTimeout>;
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
        if (wmListener) (Services as any).wm.removeListener(wmListener);
      } catch {}
    };

    return new Promise((resolve) => {
      const done = (result: { success: true } | { success: false; reason: string }) => {
        if (settled) return;
        settled = true;
        cleanup();
        clearTimeout(timer);
        if (result.success) {
          const host = cookieHostFor(type, config, lastUrl, publisherDomains);
          const cookies = readCookies(ctx, host);
          this.activeContext = { id: ctx.id, dispose: () => ctx.dispose() };
          this.activeType = type;
          // 持久化 cookie 到 keychain（重启无感续登）；失败不阻塞登录态
          persistCookies(type, config, cookies).catch(() => {});
          // 登录态改变 → 清 PDF 查找缓存
          this.clearPdfCache();
        } else {
          try {
            ctx.dispose();
          } catch {}
        }
        resolve(result);
      };

      timer = setTimeout(() => done({ success: false, reason: "timeout" }), timeoutMs);

      try {
        const win = (Zotero as any).openInViewer(loginUrl, {
          userContextId: ctx.id,
          allowJavaScript: true,
          customUserAgent:
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
        });

        // 用户关窗检测：browserRequest._makeViewerCloseListener 范式
        // onOpenWindow 捕获首个 xulWindow，onCloseWindow 按引用匹配（比 contentDOMWindow 比对可靠）
        wmListener = {
          onOpenWindow: (xulWin: any) => {
            openedXulWin ??= xulWin;
          },
          onCloseWindow: (xulWin: any) => {
            if (xulWin === openedXulWin) done({ success: false, reason: "cancelled" });
          },
        };
        (Services as any).wm.addListener(wmListener);

        // 窗口 load 完拿 browser，挂 webProgress 监听 URL 变化
        win.addEventListener("load", () => {
          browser = win.document.querySelector("browser");
          if (!browser) {
            done({ success: false, reason: "no browser" });
            return;
          }
          try {
            (Zotero as any).Utilities?.Internal?.activate?.(win);
          } catch {}

          progressListener = {
            QueryInterface: (ChromeUtils as any).generateQI([
              (Ci as any).nsIWebProgressListener,
              (Ci as any).nsISupportsWeakReference,
            ]),
            onLocationChange: () => {
              const url: string = browser.currentURI?.spec || "";
              lastUrl = url;
              const title: string =
                browser.contentTitle || browser.contentDocument?.title || "";
              const cookies = readCookies(ctx, cookieHostFor(type, config, url, publisherDomains));
              if (detectLoginSuccess({ type, url, title, cookies, publisherDomains })) {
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

  /** 登出：清 cookie context + 删 keychain 记录 + 清 PDFCache。 */
  async logout(type: LoginType, config: InstitutionalConfig): Promise<void> {
    if (this.activeType === type) {
      this.clearActiveContext();
    }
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

  private clearActiveContext(): void {
    try {
      this.activeContext?.dispose();
    } catch {}
    this.activeContext = null;
    this.activeType = null;
  }

  private clearPdfCache(): void {
    // 动态 import 避免循环依赖；失败静默
    import("./PDFCache")
      .then((m) => m.default?.clear?.())
      .catch(() => {});
  }
}

export const institutionalManager = new InstitutionalLoginManager();
export default institutionalManager;

function makeLoginInfo(origin: string, realm: string, username: string, password: string): any {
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
    origin: KEYCHAIN_ORIGIN, httpRealm: KEYCHAIN_REALM,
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
    origin: KEYCHAIN_ORIGIN, httpRealm: KEYCHAIN_REALM,
  });
  const entry = logins.find((l: any) => l.username === username);
  if (!entry) return null;
  try {
    const json = await (Zotero as any).OSKeyStore.decrypt(entry.password);
    return deserializeCookies(json);
  } catch {
    return null;
  }
}
