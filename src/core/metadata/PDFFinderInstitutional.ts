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
 * - CARSI: SP-init 需出版商配置表（Task 1.5），此处先 fallback 到 ds.carsi.edu.cn
 */
export function buildLoginUrl(type: LoginType, config: InstitutionalConfig): string {
  switch (type) {
    case "webvpn":
      return `https://webvpn.${config.school || ""}.edu.cn/`;
    case "ezproxy": {
      // scansci 修正：模板替换 {url}（config.url 形如 "https://proxy.x.edu.cn/login?url={url}"）
      const target = "https://www.sciencedirect.com";
      return (config.url || "").replace("{url}", encodeURIComponent(target));
    }
    case "carsi":
      // SP-init 完整版在 Task 1.5（出版商表）；Task 1 先 fallback
      return "https://ds.carsi.edu.cn/idp/profile/SAML2/Redirect/SSO";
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

const KEYCHAIN_ORIGIN = "chrome://leadero";
const KEYCHAIN_REALM = "Leadero Institutional Login (encrypted)";

export class InstitutionalLoginManager {
  private activeContext: { id: number; dispose: () => void } | null = null;
  private activeType: LoginType | null = null;

  isLoggedIn(type: LoginType): boolean {
    return this.activeType === type && this.activeContext !== null;
  }

  getCookieContextId(): number | undefined {
    return this.activeContext?.id;
  }
  // startLogin / persistCookies / restoreFromKeychain / logout 见 Task 2-4
}

export const institutionalManager = new InstitutionalLoginManager();
export default institutionalManager;
