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
  isSession: boolean;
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
      isSession: !!c.isSession,
    })),
  );
}

export function deserializeCookies(raw: string): SerializedCookie[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    Zotero.debug("[Leadero] src\core\metadata\PDFFinderInstitutional: " + e);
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
      // 向后兼容：旧记录无 isSession → false（restoreFromKeychain 用 expires 兜底）
      isSession: typeof c.isSession === "boolean" ? c.isSession : false,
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
export function buildLoginUrl(
  type: LoginType,
  config: InstitutionalConfig,
  doi?: string,
): string {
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

export function keychainUsername(
  type: LoginType,
  config: InstitutionalConfig,
): string {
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

// ── scansci 反向 URL 检测（per-type _detect，非全局闸门）──────────────────────
// 各 CAS/IdP cookie 名差异巨大，scansci 团队踩坑后统一用反向 URL 检测。
// 关键：每类登录有自己的 _detect 函数（browser_login.py / auth.py），不共用全局
// auth-keyword 闸门 —— 否则对 EZProxy 等过宽误杀（见 T3 review-fix A）。

/** 从 URL 提取小写 host。 */
export function hostFromUrl(url: string): string {
  return (url.match(/^https?:\/\/([^/]+)/)?.[1] || "").toLowerCase();
}

/**
 * 三类型登录成功检测（纯逻辑 —— cookies 作入参，不调 Services）。逐类型移植 scansci：
 *   - WebVPN（auth.py:240-253）：当前 host 含 "webvpn" + wengine_vpn_ticket* cookie。
 *     注：cookies 已由调用方按 webvpn 门户 host 过滤（ctx.getCookies），无需再查 cookie domain。
 *   - CARSI（browser_login.py:372-379）：on_publisher and not on_login。
 *   - EZProxy（browser_login.py:403-408）：离开 libproxy + login（反向）。
 *
 * 防御：非 http(s) URL（about:blank/data:）→ false，避免初始空文档误判。
 *
 * 已知盲区（scansci 同样存在，非本实现引入）：CARSI 的 on_login 含 "cas"，会误匹配
 * 出版商 URL 里的 "case"/"cases"（如 Case Reports 期刊）→ 该极边缘场景需用户重试或
 * 加 publisher 白名单（见 plan 附录 A，手动测后定）。
 */
export function detectLoginSuccess(p: {
  type: LoginType;
  url: string;
  cookies: { name: string }[];
  publisherDomains?: string[];
}): boolean {
  const { type, url, cookies, publisherDomains } = p;
  const urlLower = url.toLowerCase();
  if (!urlLower.startsWith("http")) return false; // 防御 about:blank / data:
  const host = hostFromUrl(url);

  switch (type) {
    case "webvpn":
      // scansci auth.py: host 含 webvpn + wengine_vpn_ticket* cookie
      if (!host.includes("webvpn")) return false;
      return cookies.some((c) => c.name.startsWith("wengine_vpn_ticket"));
    case "carsi": {
      // scansci browser_login.py: on_publisher and not on_login
      const onPublisher = (publisherDomains ?? []).some((d) =>
        urlLower.includes(d.toLowerCase()),
      );
      const onLogin = [
        "login",
        "institutional",
        "wayf",
        "saml",
        "cas",
        "idp",
      ].some((x) => urlLower.includes(x));
      return onPublisher && !onLogin;
    }
    case "ezproxy":
      // scansci browser_login.py: 离开 libproxy + login（反向）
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
function readCookies(
  ctx: { getCookies: (host: string) => Iterable<{ name: string }> },
  host: string,
): any[] {
  if (!host) return [];
  try {
    const out: any[] = [];
    for (const c of ctx.getCookies(host)) out.push(c);
    return out;
  } catch (e) {
    try {
      (Zotero as any).debug?.(`[Leadero] readCookies(${host}) failed: ${e}`);
    } catch (_e) {
      /* best-effort: ignore */
    }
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
      type === "carsi" && opts.doi
        ? findCarsiConfig(opts.doi)?.domains
        : undefined;
    const loginUrl = buildLoginUrl(type, config, opts.doi);
    return this._startLoginWithUrl(loginUrl, type, config, {
      ...opts,
      publisherDomains,
    });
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
    opts: {
      doi?: string;
      timeoutMs?: number;
      publisherDomains?: string[];
    } = {},
  ): Promise<{ success: true } | { success: false; reason: string }> {
    const timeoutMs = opts.timeoutMs ?? 300000;
    const publisherDomains =
      opts.publisherDomains ??
      (type === "carsi" && opts.doi
        ? findCarsiConfig(opts.doi)?.domains
        : undefined);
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
      } catch (_e) {
        /* best-effort: ignore */
      }
      try {
        if (wmListener) (Services as any).wm.removeListener(wmListener);
      } catch (_e) {
        /* best-effort: ignore */
      }
    };

    return new Promise((resolve) => {
      const done = (
        result: { success: true } | { success: false; reason: string },
      ) => {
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
          } catch (_e) {
            /* best-effort: ignore */
          }
        }
        resolve(result);
      };

      timer = setTimeout(
        () => done({ success: false, reason: "timeout" }),
        timeoutMs,
      );

      try {
        // 用户关窗检测：必须在 openInViewer 之前注册 wmListener（browserRequest.js:180-185
        // 范式），否则会错过窗口 onOpenWindow → openedXulWin 不赋值 → onCloseWindow 漏报取消。
        // onOpenWindow 捕获首个 xulWindow，onCloseWindow 按引用匹配（比 contentDOMWindow 比对可靠）。
        wmListener = {
          onOpenWindow: (xulWin: any) => {
            openedXulWin ??= xulWin;
          },
          onCloseWindow: (xulWin: any) => {
            if (xulWin === openedXulWin)
              done({ success: false, reason: "cancelled" });
          },
        };
        (Services as any).wm.addListener(wmListener);

        const win = (Zotero as any).openInViewer(loginUrl, {
          userContextId: ctx.id,
          allowJavaScript: true,
          customUserAgent:
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
        });

        // 窗口 load 完拿 browser，挂 webProgress 监听 URL 变化
        win.addEventListener("load", () => {
          browser = win.document.querySelector("browser");
          if (!browser) {
            done({ success: false, reason: "no browser" });
            return;
          }
          try {
            (Zotero as any).Utilities?.Internal?.activate?.(win);
          } catch (_e) {
            /* best-effort: ignore */
          }

          progressListener = {
            QueryInterface: (ChromeUtils as any).generateQI([
              (Ci as any).nsIWebProgressListener,
              (Ci as any).nsISupportsWeakReference,
            ]),
            onLocationChange: () => {
              const url: string = browser.currentURI?.spec || "";
              lastUrl = url;
              const cookies = readCookies(
                ctx,
                cookieHostFor(type, config, url, publisherDomains),
              );
              if (
                detectLoginSuccess({ type, url, cookies, publisherDomains })
              ) {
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
      const logins = (Services as any).logins.findLogins(
        KEYCHAIN_ORIGIN,
        null,
        KEYCHAIN_REALM,
      ) as any[];
      const match = logins.find((l: any) => l.username === username);
      if (match) (Services as any).logins.removeLogin(match);
    } catch (_e) {
      /* best-effort: ignore */
    }
    this.clearPdfCache();
  }

  /**
   * 重启后无感续登：从 keychain 读 cookie → newCookieContext → Services.cookies.add
   * 重塞到新容器（userContextId 是运行时数字，重启重置，需重建）。成功则 activeContext
   * 就位，findPDF Phase 3 自动带 cookie。任一步失败静默返回 false（用户需重新点登录）。
   *
   * ⚠️ 重启续登需手动测验证（Zotero 无现成范式，Mendeley 不持久化）。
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
        // nsICookieManager.add 真实签名（Gecko 115+，11 参 —— lib.gecko.xpcom.d.ts:7799）：
        //   add(aHost, aPath, aName, aValue, aIsSecure, aIsHttpOnly, aIsSession,
        //       aExpiry:i64秒级, aOriginAttributes, aSameSite:i32, aSchemeMap, aIsPartitioned?)
        // plan 初版用 new Date() + 9 参是错的（见 commit 06b01e23）。
        // isSession 直接用序列化的 nsICookie.isSession（不从 expires 推断——session cookie
        // 的 expires 在 Gecko 里不一定是 0，可能是哨兵值）。
        const isSession = !!c.isSession;
        (Services as any).cookies.add(
          c.domain,
          c.path || "/",
          c.name,
          c.value,
          !!c.isSecure,
          !!c.isHttpOnly,
          isSession, // true = session cookie
          isSession ? 0 : c.expires, // i64 秒级 unix timestamp
          { userContextId: ctx.id }, // originAttributes：塞入新容器
          1, // aSameSite = LAX（序列化未保留原 sameSite；用 LAX 最稳——0/NONE+非 secure 会被 Gecko 策略拒）
          0, // aSchemeMap（SCHEME_UNSET）
        );
      }
    } catch (e) {
      try {
        (Zotero as any).debug?.(
          `[Leadero] restoreFromKeychain cookies.add failed: ${e}`,
        );
      } catch (_e) {
        /* best-effort: ignore */
      }
      try {
        ctx.dispose();
      } catch (_e) {
        /* best-effort: ignore */
      }
      return false;
    }

    this.activeContext = { id: ctx.id, dispose: () => ctx.dispose() };
    this.activeType = type;
    return true;
  }

  private clearActiveContext(): void {
    try {
      this.activeContext?.dispose();
    } catch (_e) {
      /* best-effort: ignore */
    }
    this.activeContext = null;
    this.activeType = null;
  }

  private clearPdfCache(): void {
    // 动态 import 避免循环依赖；失败不阻塞登录态，仅记日志
    import("./PDFCache")
      .then((m) => m.default?.clear?.())
      .catch((e: any) => {
        try {
          (Zotero as any).debug?.(`[Leadero] clearPdfCache failed: ${e}`);
        } catch (_e) {
          /* best-effort: ignore */
        }
      });
  }
}

export const institutionalManager = new InstitutionalLoginManager();
export default institutionalManager;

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
  const newInfo = makeLoginInfo(
    KEYCHAIN_ORIGIN,
    KEYCHAIN_REALM,
    username,
    encrypted,
  );
  // findLogins（sync，syncLocal.js 范式）—— searchLoginsAsync 的 matchData 字段名
  // （origin vs hostname）在 Gecko 各版本不一致，positional findLogins 更可靠。
  const existing = (Services as any).logins.findLogins(
    KEYCHAIN_ORIGIN,
    null,
    KEYCHAIN_REALM,
  ) as any[];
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
  const logins = (Services as any).logins.findLogins(
    KEYCHAIN_ORIGIN,
    null,
    KEYCHAIN_REALM,
  ) as any[];
  const entry = logins.find((l: any) => l.username === username);
  if (!entry) return null;
  try {
    const json = await (Zotero as any).OSKeyStore.decrypt(entry.password);
    return deserializeCookies(json);
  } catch (e) {
    Zotero.debug("[Leadero] src\core\metadata\PDFFinderInstitutional: " + e);
    return null;
  }
}
